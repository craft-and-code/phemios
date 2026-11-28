// Only a generated pattern and tone are shareable; production capture and HTTP transport are reused.
#import "../../../src-tauri/src/presentation.m"
@interface TVPattern : NSView
@property double started;
@end
@implementation TVPattern
- (void)drawRect:(NSRect)dirty {
    (void)dirty;
    [[NSColor blackColor] setFill]; NSRectFill(self.bounds);
    CGFloat width = self.bounds.size.width / 6;
    for (int index = 0; index < 6; index++) {
        [[NSColor colorWithHue:index/6.0 saturation:0.7 brightness:0.8 alpha:1] setFill];
        NSRectFill(NSMakeRect(index*width, 0, width, self.bounds.size.height));
    }
    NSString *clock = [NSString stringWithFormat:@"Phémios TV Check · %.1f s", NSProcessInfo.processInfo.systemUptime - self.started];
    [clock drawAtPoint:NSMakePoint(48, self.bounds.size.height - 70) withAttributes:@{NSFontAttributeName:[NSFont monospacedDigitSystemFontOfSize:32 weight:NSFontWeightBold], NSForegroundColorAttributeName:NSColor.whiteColor}];
}
@end
@interface TVCheck : NSObject <NSApplicationDelegate>
@property NSWindow *window, *television;
@property TVPattern *pattern;
@property NSTextField *status;
@property NSPopUpButton *content, *source;
@property WKWebView *webAudio;
@property NSButton *start;
@property AVAudioEngine *engine;
@property AVAudioPlayerNode *tone;
@property NSTimer *timer;
@property NSString *url;
@end
static void check_ready(void *context, const char *json) {
    TVCheck *host = (__bridge TVCheck *)context;
    NSString *value = [NSString stringWithUTF8String:json];
    dispatch_async(dispatch_get_main_queue(), ^{
        if ([value containsString:@"ready"]) { host.status.stringValue = @"Flux prêt · choisissez l’Apple TV"; phemios_presentation_airplay(1, 0.5, 0.5); }
        else host.status.stringValue = value;
    });
}
@implementation TVCheck
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    (void)note;
    NSMenu *menu = [NSMenu new]; NSMenuItem *item = [NSMenuItem new]; [menu addItem:item]; NSMenu *application = [NSMenu new]; item.submenu = application;
    [application addItemWithTitle:@"Quitter Phemios TV Check" action:@selector(terminate:) keyEquivalent:@"q"]; NSApp.mainMenu = menu;
    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(200,200,700,250) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable backing:NSBackingStoreBuffered defer:NO];
    self.window.releasedWhenClosed=NO; self.window.title = @"Phemios TV Check · test isolé";
    NSTextField *description = [NSTextField wrappingLabelWithString:@"Mire 1080p et son de test uniquement. Aucun compte ni bibliothèque. Le son local se coupe après confirmation de la lecture TV et revient à l’arrêt."];
    description.frame = NSMakeRect(24,160,650,64); [self.window.contentView addSubview:description];
    self.content = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(24,120,220,32) pullsDown:NO]; [self.content addItemsWithTitles:@[@"Son et image", @"Son seul"]]; [self.window.contentView addSubview:self.content];
    self.start = [NSButton buttonWithTitle:@"Partager via AirPlay" target:self action:@selector(share:)]; self.start.frame=NSMakeRect(260,120,190,32); [self.window.contentView addSubview:self.start];
    NSButton *stop = [NSButton buttonWithTitle:@"Arrêter" target:self action:@selector(stop:)]; stop.frame=NSMakeRect(470,120,100,32); [self.window.contentView addSubview:stop];
    self.source = [[NSPopUpButton alloc] initWithFrame:NSMakeRect(24,84,220,30) pullsDown:NO]; [self.source addItemsWithTitles:@[@"Audio natif", @"Audio WebKit"]]; [self.window.contentView addSubview:self.source];
    NSButton *receiver = [NSButton buttonWithTitle:@"Récepteur AirPlay" target:self action:@selector(receiver:)]; receiver.frame=NSMakeRect(260,84,190,30); [self.window.contentView addSubview:receiver];
    self.status = [NSTextField wrappingLabelWithString:@"Prêt · le test sonore commence uniquement au clic sur Partager."]; self.status.frame=NSMakeRect(24,8,650,72); [self.window.contentView addSubview:self.status];
    self.timer = [NSTimer scheduledTimerWithTimeInterval:0.1 target:self selector:@selector(tick:) userInfo:nil repeats:YES];
    [self.window makeKeyAndOrderFront:nil]; [NSApp activateIgnoringOtherApps:YES];
}
- (void)share:(id)sender {
    (void)sender; [self stop:nil];
    if (self.source.indexOfSelectedItem == 1) {
        WKWebViewConfiguration *configuration = [WKWebViewConfiguration new]; configuration.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
        self.webAudio = [[WKWebView alloc] initWithFrame:NSMakeRect(470,84,200,34) configuration:configuration];
        [self.window.contentView addSubview:self.webAudio];
        [self.webAudio loadHTMLString:@"<!doctype html><title>Synthetic audio</title><button onclick=\"context.resume()\">Lancer le son WebKit</button><script>const context=new AudioContext();const source=new OscillatorNode(context,{frequency:440});const gain=new GainNode(context,{gain:0.04});source.connect(gain).connect(context.destination);source.start();context.resume();</script>" baseURL:nil];
    } else {
    self.engine = [AVAudioEngine new]; self.tone=[AVAudioPlayerNode new]; [self.engine attachNode:self.tone];
    AVAudioFormat *format=[[AVAudioFormat alloc] initStandardFormatWithSampleRate:48000 channels:2];
    [self.engine connect:self.tone to:self.engine.mainMixerNode format:format];
    AVAudioPCMBuffer *buffer=[[AVAudioPCMBuffer alloc] initWithPCMFormat:format frameCapacity:48000]; buffer.frameLength=48000;
    for (UInt32 index=0; index<48000; index++) for(int channel=0; channel<2; channel++) buffer.floatChannelData[channel][index]=0.04f*sin(2*M_PI*440*index/48000);
    [self.tone scheduleBuffer:buffer atTime:nil options:AVAudioPlayerNodeBufferLoops completionHandler:nil];
    NSError *error=nil; if (![self.engine startAndReturnError:&error]) { self.status.stringValue=error.localizedDescription; return; } [self.tone playAtTime:nil];
    }
    self.television=[[NSWindow alloc] initWithContentRect:NSMakeRect(50,50,1280,720) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    self.television.releasedWhenClosed=NO; self.pattern=[TVPattern new]; self.pattern.started=NSProcessInfo.processInfo.systemUptime; self.television.contentView=self.pattern; [self.television orderBack:nil];
    self.start.enabled=NO; self.status.stringValue=@"Préparation…";
    bool audio=self.content.indexOfSelectedItem==1;
    if (!phemios_presentation_start(1,(__bridge void *)self.window,(__bridge void *)self.television,self.url.UTF8String,true,audio,!audio,(__bridge void *)self,check_ready)) self.status.stringValue=@"Le partage n’a pas pu démarrer.";
}
- (void)receiver:(id)sender { (void)sender; phemios_presentation_airplay(1, 0.5, 0.5); }
- (void)tick:(NSTimer *)timer {
    (void)timer; self.pattern.needsDisplay=YES;
    PhemiosPresentation *session=held_presentation();
    if (session.retired && session.failure) { self.status.stringValue=session.failure; self.start.enabled=YES; [self.tone stop]; [self.engine stop]; }
    else if (session) {
        char *raw=phemios_presentation_state(1); NSDictionary *state=[NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:raw] dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil]; free(raw);
        NSMutableDictionary *diagnostic=[state mutableCopy]; diagnostic[@"peak"]=@(session.sound.peak); diagnostic[@"itemStatus"]=@(session.player.currentItem.status); diagnostic[@"playerStatus"]=@(session.player.status); diagnostic[@"localSuppressed"]=@(session.sound.tapDescription.muteBehavior==CATapMutedWhenTapped);
        [[NSJSONSerialization dataWithJSONObject:diagnostic options:NSJSONWritingPrettyPrinted error:nil] writeToFile:[NSTemporaryDirectory() stringByAppendingPathComponent:@"phemios-tv-check-status.json"] atomically:YES];
        if ([state[@"error"] length]) self.status.stringValue=state[@"error"];
        else self.status.stringValue=[NSString stringWithFormat:@"Sortie TV · son local %@ · signal %.3f · flux %.1f s",session.sound.tapDescription.muteBehavior==CATapMutedWhenTapped ? @"coupé" : @"actif",session.sound.peak,session.videoTrack.mediaTime];
    }
}
- (void)stop:(id)sender {
    (void)sender; phemios_presentation_stop(1); [self.webAudio evaluateJavaScript:@"context.close()" completionHandler:nil]; [self.webAudio removeFromSuperview]; self.webAudio=nil; [self.tone stop]; [self.engine stop]; self.tone=nil; self.engine=nil;
    [self.television orderOut:nil]; self.television=nil; self.pattern=nil; self.start.enabled=YES; self.status.stringValue=@"Arrêté · aucune capture active.";
}
- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender { (void)sender; [self stop:nil]; return NSTerminateNow; }
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender { (void)sender; return YES; }
@end
void phemios_tv_check_run(const char *url) { @autoreleasepool {
    [NSApplication sharedApplication]; TVCheck *host=[TVCheck new]; host.url=[NSString stringWithUTF8String:url]; NSApp.delegate=host; [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular]; [NSApp run];
} }
