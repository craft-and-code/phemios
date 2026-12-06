// Standalone encoder regression; no screen permission, television or application installation.
#import "presentation.m"
static void webkit_audio_selection_stays_in_the_exact_owner_domain(void) {
    NSString *text = @"pid/71 = {\n\tservices = {\n\t\t52 - com.apple.WebKit.GPU.OWNED\n\t\t0 - com.apple.WebKit.GPU\n\t\t53 - com.apple.WebKit.WebContent.OWNED\n\t\t54 - other.audio\n\t}\n}\n";
    assert([presentation_webkit_services(text, 71) isEqualToSet:[NSSet setWithObject:@52]]);
    assert(presentation_webkit_services(text, 72) == nil);
    assert(presentation_webkit_services(@"pid/71 = {\n", 71) == nil);
    assert(presentation_webkit_services([text stringByReplacingOccurrencesOfString:@"\n\t}" withString:@""], 71) == nil);
    assert(presentation_webkit_services([text stringByAppendingString:@"\n\tservices = {\n"], 71) == nil);
}
@interface PhemiosPresentationAudio (TestInput)
- (void)testRing:(struct PresentationAudioRing *)ring;
@end
@implementation PhemiosPresentationAudio (TestInput)
- (void)testRing:(struct PresentationAudioRing *)ring { _ring = ring; }
@end
@interface SyntheticPresentationAudio : PhemiosPresentationAudio
@property unsigned formatChange;
@end
@implementation SyntheticPresentationAudio
- (OSStatus)captureFormat:(AudioStreamBasicDescription *)format {
    *format = (AudioStreamBasicDescription){self.captureRate, kAudioFormatLinearPCM,
        kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked, 16, 1, 16, 2, 64, 0};
    switch (self.formatChange) {
        case 1: format->mSampleRate = 96000; break;
        case 2: format->mBitsPerChannel = 32; format->mBytesPerFrame = format->mBytesPerPacket = 8; break;
        case 3: format->mChannelsPerFrame = 1; break;
        case 4: format->mFormatFlags |= kAudioFormatFlagIsBigEndian; break;
        case 5: format->mFormatFlags &= ~kAudioFormatFlagIsFloat; break;
        default: break;
    }
    return noErr;
}
@end
static void changed_capture_formats_are_refused_before_consuming_audio(void) {
    for (unsigned change = 1; change <= 5; change++) {
        SyntheticPresentationAudio *tap = [SyntheticPresentationAudio new];
        struct PresentationAudioRing *ring = calloc(1, sizeof(*ring)); assert(ring);
        ring->bits = 64; [tap testRing:ring]; assert([tap prepareRate:44100]);
        ring->blocks[0].frames = 1; ring->blocks[0].host = 1000000;
        ring->blocks[0].samples[0] = ring->blocks[0].samples[1] = 0.125;
        atomic_store(&ring->write, 1); tap.formatChange = change;
        __block unsigned received = 0;
        NSString *error = [tap drain:^(CMSampleBufferRef pcm) { (void)pcm; received++; }];
        assert(error != nil && received == 0 && atomic_load(&ring->read) == 0);
        tap.mediaOnly = YES; double samples[2] = {0}; error = nil;
        assert([tap readFrames:samples capacity:1 error:&error] == -1 && error != nil);
        assert(atomic_load(&ring->read) == 0);
        [tap stop];
    }
}
static void audio_tap_resamples_the_signal_off_the_device_callback(void) {
    for (int mode = 0; mode < 2; mode++) {
        double rate = mode ? 44100 : 48000;
        UInt32 frames = mode ? 441 : 480;
        PhemiosPresentationAudio *tap = [SyntheticPresentationAudio new];
        struct PresentationAudioRing *ring = calloc(1, sizeof(*ring)); assert(ring);
        ring->bits = 64; [tap testRing:ring]; assert([tap prepareRate:rate]);
        __block size_t received = 0; __block double energy = 0;
        for (unsigned tick = 0; tick < 100; tick++) {
            struct PresentationAudioBlock *block = &ring->blocks[tick % PRESENTATION_AUDIO_SLOTS];
            block->frames = frames; block->host = CMClockConvertHostTimeToSystemUnits(CMTimeAdd(CMTimeMake(10, 1), CMTimeMake((int64_t)tick * frames, (int32_t)rate)));
            for (unsigned frame = 0; frame < frames; frame++) {
                float value = 0.25f * sin(2 * M_PI * 440 * (tick * frames + frame) / rate);
                block->samples[frame * 2] = value; block->samples[frame * 2 + 1] = -value;
            }
            atomic_store(&ring->write, tick + 1);
            assert([tap drain:^(CMSampleBufferRef pcm) {
                assert(CMAudioFormatDescriptionGetStreamBasicDescription(CMSampleBufferGetFormatDescription(pcm))->mSampleRate == 48000);
                CMBlockBufferRef data = CMSampleBufferGetDataBuffer(pcm);
                char *bytes = NULL; assert(CMBlockBufferGetDataPointer(data, 0, NULL, NULL, &bytes) == noErr);
                const float *samples = (const float *)bytes;
                size_t count = CMSampleBufferGetNumSamples(pcm); received += count;
                for (size_t frame=0; frame<count; frame++) { energy += samples[frame*2]*samples[frame*2]; assert(fabs(samples[frame*2] + samples[frame*2+1]) < 0.0001); }
            }] == nil);
        }
        assert(received > 47744 && received <= 48000 && sqrt(energy / received) > 0.15);
        [tap stop]; [tap stop];
    }
}
static void resampled_audio_keeps_one_continuous_output_clock(void) {
    const double rates[] = {44100, 48000, 96000, 192000};
    for (unsigned mode = 0; mode < sizeof(rates) / sizeof(*rates); mode++) {
        double rate = rates[mode];
        PhemiosPresentationAudio *tap = [SyntheticPresentationAudio new];
        struct PresentationAudioRing *ring = calloc(1, sizeof(*ring)); assert(ring);
        ring->bits = 64; [tap testRing:ring]; assert([tap prepareRate:rate]);
        __block CMTime end = kCMTimeInvalid;
        __block size_t received = 0;
        for (unsigned tick = 0; tick < 64; tick++) {
            struct PresentationAudioBlock *block = &ring->blocks[tick % PRESENTATION_AUDIO_SLOTS];
            block->frames = 512;
            CMTime time = CMTimeAdd(CMTimeMake(10, 1), CMTimeMake((int64_t)tick * 512, (int32_t)rate));
            if (tick >= 32) time = CMTimeAdd(time, CMTimeMake(1, 20));
            block->host = CMClockConvertHostTimeToSystemUnits(time);
            for (unsigned sample = 0; sample < block->frames * 2; sample++) block->samples[sample] = 0.125;
            atomic_store(&ring->write, tick + 1);
            assert([tap drain:^(CMSampleBufferRef pcm) {
                CMTime start = CMSampleBufferGetPresentationTimeStamp(pcm);
                if (tick == 32) {
                    assert(fabs(CMTimeGetSeconds(CMTimeSubtract(start, time))) < 1e-7);
                } else if (CMTIME_IS_VALID(end)) {
                    double gap = CMTimeGetSeconds(CMTimeSubtract(start, end));
                    if (fabs(gap) > 1e-7) fprintf(stderr, "Audio clock at %.0f Hz: gap %.9f s after %zu output frames\n", rate, gap, received);
                    assert(fabs(gap) < 1e-7);
                }
                size_t count = CMSampleBufferGetNumSamples(pcm);
                received += count; end = CMTimeAdd(start, CMTimeMake((int64_t)count, 48000));
            }] == nil);
        }
        assert(received > 64 * 512 * 48000 / rate - 512);
        [tap stop];
    }
}
@interface ExternalAirplayPlayer : AVPlayer
@end
@implementation ExternalAirplayPlayer
- (BOOL)isExternalPlaybackActive { return YES; }
- (AVPlayerTimeControlStatus)timeControlStatus { return AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate; }
@end
@interface SuppressionCheck : PhemiosPresentationAudio
@property unsigned requests;
@end
@implementation SuppressionCheck
- (NSString *)mute { self.requests++; return nil; }
@end
static void local_suppression_requires_the_owned_live_share(void) {
    PhemiosPresentation *session = [PhemiosPresentation new]; session.identifier = 71;
    SuppressionCheck *sound = [SuppressionCheck new]; session.sound = sound;
    @synchronized(PhemiosPresentation.class) { current = session; }
    phemios_presentation_remote_audio(72); dispatch_sync(session.queue, ^{}); assert(sound.requests == 0);
    phemios_presentation_remote_audio(71); dispatch_sync(session.queue, ^{}); assert(sound.requests == 1);
    session.retired = YES;
    phemios_presentation_remote_audio(71); dispatch_sync(session.queue, ^{}); assert(sound.requests == 1);
    @synchronized(PhemiosPresentation.class) { current = nil; }
}
static void external_playback_does_not_wait_for_the_local_player_clock(void) {
    PhemiosPresentation *session = [PhemiosPresentation new];
    session.player = [ExternalAirplayPlayer new];
    assert(session.player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate);
    assert([session airplayActive]);
    session.player = [AVPlayer new];
    assert(![session airplayActive]); session.player = nil;
}
static void audio_callback_preserves_stereo_and_bounds_its_reserve(void) {
    struct PresentationAudioRing *ring = calloc(1, sizeof(*ring)); assert(ring);
    ring->bits = 32;
    float samples[] = {0.25, -0.5, 0.75, -1};
    AudioBufferList input = {1, {{2, sizeof(samples), samples}}};
    AudioTimeStamp time = {0}; time.mHostTime = 123; time.mFlags = kAudioTimeStampHostTimeValid;
    presentation_audio_copy(0, NULL, &input, &time, NULL, NULL, ring);
    assert(atomic_load(&ring->write) == 1 && !atomic_load(&ring->invalid));
    assert(ring->blocks[0].frames == 2 && ring->blocks[0].host == 123);
    for (unsigned i = 0; i < 4; i++) assert(ring->blocks[0].samples[i] == (double)samples[i]);
    for (int index=1; index<PRESENTATION_AUDIO_SLOTS; index++) presentation_audio_copy(0, NULL, &input, &time, NULL, NULL, ring);
    assert(!atomic_load(&ring->invalid));
    presentation_audio_copy(0, NULL, &input, &time, NULL, NULL, ring);
    assert(atomic_load(&ring->invalid) && atomic_load(&ring->write) == PRESENTATION_AUDIO_SLOTS);
    free(ring);
}
static void media_capture_preserves_float64_and_excludes_its_own_processed_output(void) {
    struct PresentationAudioRing *ring = calloc(1, sizeof(*ring)); assert(ring); ring->bits = 64;
    double samples[] = {0.5 + 0x1p-40, -0.5 - 0x1p-40};
    AudioBufferList input = {1, {{2, sizeof(samples), samples}}};
    AudioTimeStamp time = {0}; time.mHostTime = 7; time.mFlags = kAudioTimeStampHostTimeValid;
    presentation_audio_copy(0, NULL, &input, &time, NULL, NULL, ring);
    assert(atomic_load(&ring->write) == 1 && !atomic_load(&ring->invalid));
    assert(memcmp(samples, ring->blocks[0].samples, sizeof(samples)) == 0); free(ring);
    NSSet *webkit = [NSSet setWithObject:@52];
    assert(presentation_process_selected(52, 71, webkit, YES, YES));
    assert(!presentation_process_selected(71, 71, webkit, YES, YES));
    assert(!presentation_process_selected(54, 71, webkit, YES, YES));
    assert(presentation_process_selected(71, 71, webkit, NO, YES));
    assert(!presentation_process_selected(52, 71, webkit, NO, YES));
    assert(presentation_process_selected(52, 71, webkit, NO, NO));
}
static void media_capture_drains_small_callbacks_in_order_without_backlog(void) {
    struct PresentationAudioRing *ring = calloc(1, sizeof(*ring)); assert(ring); ring->bits = 64;
    double samples[] = {0.5 + 0x1p-40, -0.5 - 0x1p-40};
    AudioBufferList input = {1, {{2, sizeof(samples), samples}}};
    AudioTimeStamp time = {0}; time.mHostTime = 7; time.mFlags = kAudioTimeStampHostTimeValid;
    for (int i=0; i<16; i++) presentation_audio_copy(0, NULL, &input, &time, NULL, NULL, ring);
    double output[64] = {0};
    assert(presentation_audio_read(ring, output, 10) == 10);
    assert(atomic_load(&ring->read) == 10);
    assert(presentation_audio_read(ring, output + 20, 22) == 6);
    assert(atomic_load(&ring->read) == 16);
    for (int i=0; i<32; i++) assert(output[i] == samples[i%2]);
    assert(presentation_audio_read(ring, output, 32) == 0);
    atomic_store(&ring->invalid, true);
    assert(presentation_audio_read(ring, output, 32) == -1);
    free(ring);
}
typedef struct {
    __unsafe_unretained PhemiosPresentation *session;
    BOOL ready;
    double encodedSeconds;
} StartupReadiness;
static void startup_ready(void *context, const char *json) {
    if (strstr(json, "ready")) {
        StartupReadiness *startup = context;
        @synchronized(startup->session) {
            startup->ready = YES;
            startup->encodedSeconds = startup->session.videoTrack.mediaTime;
        }
    }
}
static CMSampleBufferRef sound(CMTime time) {
    const size_t frames = 1600, bytes = frames * 2 * sizeof(float);
    AudioStreamBasicDescription format = {48000, kAudioFormatLinearPCM, kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked, 8, 1, 8, 2, 32, 0};
    BOOL planar = ((int)CMTimeGetSeconds(time) % 2) != 0;
    if (planar) { format.mFormatFlags |= kAudioFormatFlagIsNonInterleaved; format.mBytesPerFrame = 4; format.mBytesPerPacket = 4; }
    CMAudioFormatDescriptionRef description = NULL;
    assert(CMAudioFormatDescriptionCreate(NULL, &format, 0, NULL, 0, NULL, NULL, &description) == noErr);
    CMBlockBufferRef data = NULL;
    assert(CMBlockBufferCreateWithMemoryBlock(NULL, NULL, bytes, NULL, NULL, 0, bytes, 0, &data) == noErr);
    float samples[3200];
    double position = CMTimeGetSeconds(time) * 48000;
    for (size_t frame = 0; frame < frames; frame++) {
        float value = 0.25f * sin(2 * M_PI * 440 * (position + frame) / 48000);
        samples[planar ? frame : frame * 2] = value;
        samples[planar ? frames + frame : frame * 2 + 1] = value;
    }
    assert(CMBlockBufferReplaceDataBytes(samples, data, 0, bytes) == noErr);
    CMSampleBufferRef buffer = NULL;
    assert(CMAudioSampleBufferCreateReadyWithPacketDescriptions(NULL, data, description, frames, time, NULL, &buffer) == noErr);
    CFRelease(data); CFRelease(description); return buffer;
}
static void route_loss_ends_an_established_share(void) {
    PhemiosPresentation *session = [PhemiosPresentation new];
    session.player = [AVPlayer new]; session.player.muted = YES;
    [session.player addObserver:session forKeyPath:@"externalPlaybackActive" options:NSKeyValueObservingOptionNew context:NULL];
    session.airplayStarted = YES;
    [session observeValueForKeyPath:@"externalPlaybackActive" ofObject:session.player change:@{} context:NULL];
    NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:1];
    while (!session.retired && deadline.timeIntervalSinceNow > 0) [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
    assert(session.retired && session.failure.length > 0);
    [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
}
static void choosing_another_route_does_not_abort_the_share(void) {
    PhemiosPresentation *session = [PhemiosPresentation new];
    session.player = [AVPlayer new]; session.player.muted = YES;
    [session.player addObserver:session forKeyPath:@"externalPlaybackActive" options:NSKeyValueObservingOptionNew context:NULL];
    session.airplayStarted = YES;
    AVRoutePickerView *picker = [AVRoutePickerView new];
    [session routePickerViewWillBeginPresentingRoutes:picker];
    [session observeValueForKeyPath:@"externalPlaybackActive" ofObject:session.player change:@{} context:NULL];
    [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
    assert(!session.retired && session.failure == nil);
    [session routePickerViewDidEndPresentingRoutes:picker];
    assert(!session.choosingRoute && !session.airplayStarted);
    [session stop];
    [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.02]];
}
static void avc_codec_uses_the_bounded_decoder_record(void) {
    const uint8_t bytes[] = {0, 0, 0, 12, 'a', 'v', 'c', 'C', 1, 0x4d, 0x40, 0x28};
    assert([presentation_avc_codec([NSData dataWithBytes:bytes length:sizeof(bytes)]) isEqualToString:@"avc1.4D4028"]);
    for (NSUInteger length = 0; length < sizeof(bytes); length++) assert(presentation_avc_codec([NSData dataWithBytes:bytes length:length]) == nil);
    uint8_t invalid[sizeof(bytes)]; memcpy(invalid, bytes, sizeof(bytes)); invalid[3] = 13;
    assert(presentation_avc_codec([NSData dataWithBytes:invalid length:sizeof(invalid)]) == nil);
    invalid[3] = 12; invalid[8] = 2;
    assert(presentation_avc_codec([NSData dataWithBytes:invalid length:sizeof(invalid)]) == nil);
    PhemiosPresentation *unexpected = [PhemiosPresentation new];
    unexpected.writer = [[AVAssetWriter alloc] initWithContentType:UTTypeMPEG4Movie];
    [unexpected assetWriter:unexpected.writer didOutputSegmentData:[NSData data] segmentType:AVAssetSegmentTypeInitialization segmentReport:nil];
    assert(unexpected.retired && unexpected.failure.length > 0);
}
static void playback_crop_excludes_chrome_and_fills_a_sixteen_nine_frame(void) {
    for (int index = 0; index < 3; index++) {
        NSRect content = index == 0 ? NSMakeRect(0, 0, 1280, 800) : index == 1 ? NSMakeRect(0, 0, 390, 844) : NSMakeRect(0, 0, 2000, 800);
        CGRect crop = presentation_crop(content, content.size.height + 28);
        assert(fabs(crop.size.width / crop.size.height - 16.0 / 9.0) < 0.0001);
        assert(crop.origin.y >= 28 && CGRectGetMaxY(crop) <= content.size.height + 28);
        assert(fabs(CGRectGetMidX(crop) - NSMidX(content)) < 0.001);
        assert(fabs(CGRectGetMidY(crop) - NSMidY(content) - 28) < 0.001);
        assert(fabs(crop.size.width - content.size.width) < .001 || fabs(crop.size.height - content.size.height) < .001);
    }
}
static void playback_pixels_exclude_chrome_and_capture_letterboxing(void) {
    PhemiosPresentation *session = [PhemiosPresentation new];
    session.playbackOnly = YES; session.airplay = YES;
    session.crop = CGRectMake(.05, 20.0 / 150, .8, .6);
    assert([session encoder]);
    CVPixelBufferRef source = NULL;
    assert(CVPixelBufferCreate(NULL, 200, 150, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef)@{(NSString *)kCVPixelBufferIOSurfacePropertiesKey:@{}}, &source) == kCVReturnSuccess);
    CVPixelBufferLockBaseAddress(source, 0);
    uint8_t *bytes = CVPixelBufferGetBaseAddress(source); size_t stride = CVPixelBufferGetBytesPerRow(source);
    for(size_t y=0;y<150;y++) for(size_t x=0;x<200;x++) {
        BOOL inside=x>=10 && x<170 && y>=20 && y<110;
        uint8_t *pixel=bytes+y*stride+x*4;
        pixel[0]=inside?10:255; pixel[1]=inside?180:0; pixel[2]=inside?10:255; pixel[3]=255;
    }
    CVPixelBufferUnlockBaseAddress(source, 0);
    NSDictionary *info=@{SCStreamFrameInfoContentRect:CFBridgingRelease(CGRectCreateDictionaryRepresentation(CGRectMake(0,0,100,75))), SCStreamFrameInfoScaleFactor:@2};
    CVPixelBufferRef cropped=[session cropFrame:source info:info];
    assert(cropped && CVPixelBufferGetWidth(cropped)==1920 && CVPixelBufferGetHeight(cropped)==1080);
    CVPixelBufferLockBaseAddress(cropped,kCVPixelBufferLock_ReadOnly);
    bytes=CVPixelBufferGetBaseAddress(cropped);stride=CVPixelBufferGetBytesPerRow(cropped);
    for(size_t y=32;y<1080;y+=500) for(size_t x=32;x<1920;x+=900) {
        const uint8_t *pixel=bytes+y*stride+x*4;
        assert(pixel[1]>150 && pixel[0]<30 && pixel[2]<30);
    }
    CVPixelBufferUnlockBaseAddress(cropped,kCVPixelBufferLock_ReadOnly);CVPixelBufferRelease(cropped);
    assert([session cropFrame:source info:@{}]==NULL);
    session.crop=CGRectMake(0,0,2,2);assert([session cropFrame:source info:info]==NULL);
    CVPixelBufferRelease(source);[session stop];
}
static void early_playback_frame_waits_for_the_native_pcm_encoder(void) {
    PhemiosPresentation *session = [PhemiosPresentation new];
    session.playbackOnly = YES; session.airplay = YES; session.crop = CGRectMake(0,0,1,1);
    CVPixelBufferRef image = NULL;
    assert(CVPixelBufferCreate(NULL,200,150,kCVPixelFormatType_32BGRA,(__bridge CFDictionaryRef)@{(NSString *)kCVPixelBufferIOSurfacePropertiesKey:@{}},&image)==kCVReturnSuccess);
    CMVideoFormatDescriptionRef format = NULL;
    assert(CMVideoFormatDescriptionCreateForImageBuffer(NULL,image,&format)==noErr);
    CMSampleTimingInfo timing={CMTimeMake(1,30),CMTimeMake(1,30),kCMTimeInvalid};
    CMSampleBufferRef sample = NULL;
    assert(CMSampleBufferCreateReadyWithImageBuffer(NULL,image,format,&timing,&sample)==noErr);
    NSMutableDictionary *info = ((__bridge NSArray *)CMSampleBufferGetSampleAttachmentsArray(sample,YES)).firstObject;
    info[SCStreamFrameInfoStatus]=@(SCFrameStatusComplete);
    info[SCStreamFrameInfoContentRect]=CFBridgingRelease(CGRectCreateDictionaryRepresentation(CGRectMake(0,0,100,75)));
    info[SCStreamFrameInfoScaleFactor]=@2;
    [session stream:(SCStream *)(id)[NSObject new] didOutputSampleBuffer:sample ofType:SCStreamOutputTypeScreen];
    assert(!session.retired && !session.failure && session.frame);
    assert(CVPixelBufferGetWidth(session.frame)==200);
    assert(![session prepareVideoFrame]);
    assert([session encoder]);
    // A static window need not send another complete capture after encoder initialization.
    assert([session prepareVideoFrame]);
    assert(!session.retired && session.frame && CVPixelBufferGetWidth(session.frame)==1920);
    CVPixelBufferRef prepared=session.frame;
    assert([session prepareVideoFrame] && session.frame==prepared);
    CFRelease(sample);CFRelease(format);CVPixelBufferRelease(image);[session stop];
}
// Advance both tracks and wait for writer backpressure before asserting an accepted picture.
static void append_clock_picture(PhemiosPresentation *session, CMTime host) {
    [session silenceUntil:CMTimeSubtract(host,session.epoch)];
    NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:5];
    while (!session.video.readyForMoreMediaData && deadline.timeIntervalSinceNow > 0) usleep(1000);
    assert(session.video.readyForMoreMediaData);
    assert([session appendVideoAt:host]);
}
// A delayed screen callback must not retimestamp old picture content to the encoder's present.
static void captured_picture_keeps_the_audio_host_clock(void) {
    PhemiosPresentation *session = [PhemiosPresentation new];
    session.airplay = YES; session.epoch = CMTimeMake(10,1);
    assert([session encoder]);
    CVPixelBufferRef image = NULL;
    assert(CVPixelBufferPoolCreatePixelBuffer(NULL, session.pixels.pixelBufferPool, &image)==kCVReturnSuccess);
    CMVideoFormatDescriptionRef format = NULL;
    assert(CMVideoFormatDescriptionCreateForImageBuffer(NULL,image,&format)==noErr);
    CMSampleTimingInfo timing={CMTimeMake(1,30),CMTimeMake(51,5),kCMTimeInvalid};
    CMSampleBufferRef sample = NULL;
    assert(CMSampleBufferCreateReadyWithImageBuffer(NULL,image,format,&timing,&sample)==noErr);
    [session stream:(SCStream *)(id)session didOutputSampleBuffer:sample ofType:SCStreamOutputTypeScreen];
    // The sample depicts 200 ms; delivery/encoding happens 300 ms later.
    append_clock_picture(session,CMTimeMake(21,2));
    assert(CMTimeCompare(session.lastVideo,CMTimeMake(1,5))==0);
    // An unchanged picture still advances HLS, with strictly increasing timestamps.
    append_clock_picture(session,CMTimeMake(32,3));
    assert(CMTimeCompare(session.lastVideo,CMTimeMake(2,3))==0);
    // A subsequently delayed capture may not rewind the writer's video clock.
    [session stream:(SCStream *)(id)session didOutputSampleBuffer:sample ofType:SCStreamOutputTypeScreen];
    append_clock_picture(session,CMTimeMake(11,1));
    assert(CMTimeCompare(session.lastVideo,CMTimeMake(2,3))==0);
    // Fresh captures resume on their original host timestamp.
    CMSampleBufferRef fresh = NULL;
    timing.presentationTimeStamp=CMTimeMake(65,6);
    assert(CMSampleBufferCreateReadyWithImageBuffer(NULL,image,format,&timing,&fresh)==noErr);
    [session stream:(SCStream *)(id)session didOutputSampleBuffer:fresh ofType:SCStreamOutputTypeScreen];
    append_clock_picture(session,CMTimeMake(11,1));
    assert(CMTimeCompare(session.lastVideo,CMTimeMake(5,6))==0);
    CMSampleBufferRef future = NULL;
    timing.presentationTimeStamp=CMTimeMake(23,2);
    assert(CMSampleBufferCreateReadyWithImageBuffer(NULL,image,format,&timing,&future)==noErr);
    [session stream:(SCStream *)(id)session didOutputSampleBuffer:future ofType:SCStreamOutputTypeScreen];
    append_clock_picture(session,CMTimeMake(45,4)); assert(session.framePending);
    assert(CMTimeCompare(session.lastVideo,CMTimeMake(5,6))==0);
    append_clock_picture(session,CMTimeMake(23,2)); assert(!session.framePending);
    assert(CMTimeCompare(session.lastVideo,CMTimeMake(3,2))==0);
    CFRelease(future); CFRelease(fresh); CFRelease(sample); CFRelease(format); CVPixelBufferRelease(image); [session stop];
}
int main(int argc, const char **argv) {
    @autoreleasepool {
        captured_picture_keeps_the_audio_host_clock();
        early_playback_frame_waits_for_the_native_pcm_encoder();
        playback_crop_excludes_chrome_and_fills_a_sixteen_nine_frame();
        audio_callback_preserves_stereo_and_bounds_its_reserve();
        media_capture_preserves_float64_and_excludes_its_own_processed_output();
        media_capture_drains_small_callbacks_in_order_without_backlog();
        audio_tap_resamples_the_signal_off_the_device_callback();
        resampled_audio_keeps_one_continuous_output_clock();
        changed_capture_formats_are_refused_before_consuming_audio();
        webkit_audio_selection_stays_in_the_exact_owner_domain();
        playback_pixels_exclude_chrome_and_capture_letterboxing();
        external_playback_does_not_wait_for_the_local_player_clock();
        local_suppression_requires_the_owned_live_share();
        avc_codec_uses_the_bounded_decoder_record();
        route_loss_ends_an_established_share();
        choosing_another_route_does_not_abort_the_share();
        PhemiosPresentation *session = [PhemiosPresentation new];
        session.audioOnly = argc > 1 && strcmp(argv[1], "audio") == 0;
        session.airplay = session.audioOnly || (argc > 1 && strcmp(argv[1], "airplay") == 0);
        assert([session encoder]);
        if (session.audioOnly) assert(session.video == nil && session.pixels == nil && session.writer.inputs.count == 1);
        session.epoch = CMTimeMake(10, 1);
        StartupReadiness startup = {.session = session}; session.replyContext = &startup; session.reply = startup_ready;
        BOOL checkedRetention = NO;
        for (int index = 0; index < 1250; index++) {
            @autoreleasepool {
                NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:5];
                while (((!session.audioOnly && !session.video.readyForMoreMediaData) || !session.audio.readyForMoreMediaData) && deadline.timeIntervalSinceNow > 0) usleep(1000);
                if ((!session.audioOnly && !session.video.readyForMoreMediaData) || !session.audio.readyForMoreMediaData) fprintf(stderr, "Frame %d: status %ld; %s; %s\n", index, (long)session.writer.status, session.writer.error.description.UTF8String ?: "", session.failure.UTF8String ?: "");
                assert((session.audioOnly || session.video.readyForMoreMediaData) && session.audio.readyForMoreMediaData);
                if (!session.audioOnly) {
                CVPixelBufferRef image = NULL;
                assert(CVPixelBufferPoolCreatePixelBuffer(NULL, session.pixels.pixelBufferPool, &image) == kCVReturnSuccess);
                assert(CVPixelBufferGetWidth(image) == 1920 && CVPixelBufferGetHeight(image) == 1080);
                CVPixelBufferLockBaseAddress(image, 0);
                memset(CVPixelBufferGetBaseAddress(image), index % 255, CVPixelBufferGetBytesPerRow(image) * CVPixelBufferGetHeight(image));
                CVPixelBufferUnlockBaseAddress(image, 0);
                CMTime time = CMTimeMake(index, 30);
                CMVideoFormatDescriptionRef format = NULL;
                assert(CMVideoFormatDescriptionCreateForImageBuffer(NULL,image,&format)==noErr);
                CMSampleTimingInfo timing={CMTimeMake(1,30),CMTimeAdd(time,session.epoch),kCMTimeInvalid};
                CMSampleBufferRef sample = NULL;
                assert(CMSampleBufferCreateReadyWithImageBuffer(NULL,image,format,&timing,&sample)==noErr);
                [session stream:(SCStream *)(id)session didOutputSampleBuffer:sample ofType:SCStreamOutputTypeScreen];
                // Simulate 300 ms of capture delivery delay; decoded HLS must keep the original clock.
                BOOL accepted = [session appendVideoAt:CMTimeAdd(timing.presentationTimeStamp,CMTimeMake(3,10))];
                if (!accepted) fprintf(stderr, "Video frame %d failed: %s; %s\n",index,session.writer.error.description.UTF8String ?: "",session.failure.UTF8String ?: "");
                assert(accepted && CMTimeCompare(session.lastVideo,time)==0);
                CFRelease(sample); CFRelease(format); CVPixelBufferRelease(image);
                }
                CMTime time = CMTimeMake(index, 30);
                if (index < 60 || index > 1200) [session silenceUntil:time];
                else {
                    CMSampleBufferRef audio = sound(CMTimeAdd(time, session.epoch));
                    [session stream:(SCStream *)(id)session didOutputSampleBuffer:audio ofType:SCStreamOutputTypeAudio]; CFRelease(audio);
                }
                @synchronized(session) {
                    if (session.videoTrack.mediaTime >= 4) assert(startup.ready);
                    if (!checkedRetention && session.videoTrack.sequence >= 8) {
                        assert(session.resources[@"segment-0.m4s"].length > 0);
                        checkedRetention = YES;
                    }
                }
            }
        }
        @synchronized(session) {
            assert(startup.ready);
            if (session.airplay) {
                fprintf(stderr, "AirPlay first usable fragment published at %.3f encoded seconds\n", startup.encodedSeconds);
                assert(startup.encodedSeconds > 0 && startup.encodedSeconds <= 1.0);
            }
        }
        assert(checkedRetention);
        [session.video markAsFinished]; [session.audio markAsFinished];
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        [session.writer finishWritingWithCompletionHandler:^{dispatch_semaphore_signal(done);}];
        assert(dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)) == 0);
        if(session.writer.error) fprintf(stderr, "%s\n", session.writer.error.description.UTF8String);
        assert(session.writer.status == AVAssetWriterStatusCompleted);
        @synchronized(session) {
            assert(session.resources[@"init.mp4"].length > 0);
            if (session.audioOnly) assert(presentation_avc_codec(session.resources[@"init.mp4"]) == nil);
            assert(session.resources[@"segment-0.m4s"] == nil);
            assert(session.resources.count <= 34);
            assert(session.videoTrack.segments.count >= 3 && session.videoTrack.segments.count <= 8);
            NSString *playlist = [[NSString alloc] initWithData:session.resources[@"index.m3u8"] encoding:NSUTF8StringEncoding];
            if (session.airplay) {
                assert([playlist containsString:@"#EXT-X-MAP:URI=\"init.mp4\""]);
                assert(session.resources[@"stream.m3u8"] == nil);
            } else {
                assert([playlist containsString:@"#EXT-X-STREAM-INF:"]);
                assert([playlist containsString:@"RESOLUTION=1920x1080"]);
                assert([playlist containsString:@"FRAME-RATE=30.000"]);
                assert([playlist containsString:@",mp4a.40.2\""]);
                assert([playlist hasSuffix:@"stream.m3u8\n"]);
                NSString *media = [[NSString alloc] initWithData:session.resources[@"stream.m3u8"] encoding:NSUTF8StringEncoding];
                assert([media containsString:@"#EXT-X-MAP:URI=\"init.mp4\""]);
                assert(![media containsString:@"#EXT-X-STREAM-INF:"]);
            }
            NSURL *folder = [NSURL fileURLWithPath:session.audioOnly ? @"/tmp/phemios-presentation-encoding-audio" : session.airplay ? @"/tmp/phemios-presentation-encoding-airplay" : @"/tmp/phemios-presentation-encoding" isDirectory:YES];
            [[NSFileManager defaultManager] createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:nil];
            for(NSString *name in session.resources) [session.resources[name] writeToURL:[folder URLByAppendingPathComponent:name] atomically:YES];
            session.identifier = 17;
            @synchronized(PhemiosPresentation.class) {current = session;}
            size_t length = 0;
            assert(phemios_presentation_read(18, "index.m3u8", &length) == NULL);
            unsigned char *copy = phemios_presentation_read(17, "index.m3u8", &length);
            assert(copy && length > 0); phemios_presentation_free(copy);
            session.retired = YES;
            assert(phemios_presentation_read(17, "index.m3u8", &length) == NULL);
            @synchronized(PhemiosPresentation.class) {current = nil;}
            printf("Encoded %lu HLS segments with %s; %s playlist valid.\n", (unsigned long)session.videoTrack.segments.count, session.audioOnly ? "AAC only" : "H.264/AAC", session.airplay ? "unchanged AirPlay media" : "Cast master and media");
        }
    }
    return 0;
}
