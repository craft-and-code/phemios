// WebKit's audio HAL client is its per-application GPU XPC service, not the host PID.
// Query only this process's launchd domain; never select every WebKit audio client.
static NSSet<NSNumber *> *presentation_webkit_services(NSString *text, pid_t owner) {
    if (![text hasPrefix:[NSString stringWithFormat:@"pid/%d = {\n", owner]]) return nil;
    NSArray<NSString *> *parts = [text componentsSeparatedByString:@"\n\tservices = {\n"];
    if (parts.count != 2) return nil;
    NSRange end = [parts[1] rangeOfString:@"\n\t}"];
    if (end.location == NSNotFound) return nil;
    NSString *services = [parts[1] substringToIndex:end.location];
    NSMutableSet *pids = [NSMutableSet set];
    for (NSString *line in [services componentsSeparatedByString:@"\n"]) {
        NSArray *fields = [[line componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"length > 0"]];
        if (fields.count != 3) continue;
        NSString *label = fields[2];
        if (![label isEqualToString:@"com.apple.WebKit.GPU"] && ![label hasPrefix:@"com.apple.WebKit.GPU."]) continue;
        NSScanner *scanner = [NSScanner scannerWithString:fields[0]]; long long pid = 0;
        if ([scanner scanLongLong:&pid] && scanner.isAtEnd && pid > 0 && pid <= INT_MAX) [pids addObject:@(pid)];
    }
    return pids;
}
static NSSet<NSNumber *> *presentation_owned_webkit(void) {
    // ponytail: launchctl's diagnostic layout is not a versioned API. Refuse changed,
    // oversized or timed-out output; replace with an SDK ownership query when available.
    NSTask *task = [NSTask new]; task.executableURL = [NSURL fileURLWithPath:@"/bin/launchctl"];
    task.arguments = @[@"print", [NSString stringWithFormat:@"pid/%d", getpid()]];
    NSPipe *pipe = [NSPipe pipe]; task.standardOutput = pipe; task.standardError = NSFileHandle.fileHandleWithNullDevice;
    if (![task launchAndReturnError:nil]) return nil;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{ if (task.running) [task terminate]; });
    NSData *data = [pipe.fileHandleForReading readDataOfLength:65537];
    if (data.length > 65536) [task terminate];
    [task waitUntilExit];
    if (task.terminationStatus || data.length > 65536) return nil;
    return presentation_webkit_services([[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding], getpid());
}
