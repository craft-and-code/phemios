// The app-owned WebKit decoder/capture boundary. No filesystem, URL extraction or system-wide audio.
static void phemios_media_error(char *target, size_t capacity, NSString *message) {
    if (target && capacity) snprintf(target, capacity, "%s", message.UTF8String ?: "Capture audio indisponible.");
}
bool phemios_media_audio_available(void) { if (@available(macOS 14.2, *)) return true; return false; }
void *phemios_media_audio_start(char *error, size_t capacity, double *rate) {
    @autoreleasepool {
        PhemiosPresentationAudio *source = [PhemiosPresentationAudio new]; source.mediaOnly = YES;
        NSString *failure = [source start];
        if (failure) { [source stop]; phemios_media_error(error, capacity, failure); return NULL; }
        *rate = source.captureRate;
        return (__bridge_retained void *)source;
    }
}
long phemios_media_audio_read(void *handle, double *samples, size_t frames, char *error, size_t capacity) {
    @autoreleasepool {
        if (!handle || !samples || frames > PRESENTATION_AUDIO_FRAMES) { phemios_media_error(error, capacity, @"Réserve de capture invalide."); return -1; }
        NSString *failure = nil;
        NSInteger count = [(__bridge PhemiosPresentationAudio *)handle readFrames:samples capacity:frames error:&failure];
        if (count < 0) phemios_media_error(error, capacity, failure);
        return count;
    }
}
void phemios_media_audio_stop(void *handle) {
    @autoreleasepool { if (handle) { PhemiosPresentationAudio *source = (__bridge_transfer PhemiosPresentationAudio *)handle; [source stop]; } }
}
