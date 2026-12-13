// Real native AirPlay and Cast fMP4 regressions, without capture permission or a receiver.
#include <assert.h>
#include "presentation.m"
static bool dummy_read(void *context, int32_t *frames, size_t count, PhemiosPcmInfo *info, char *error, size_t size) {
    (void)context; (void)frames; (void)count; (void)info; (void)error; (void)size; return false;
}
@interface RefusingAirPlayEncoder : PhemiosPresentation
@end
@implementation RefusingAirPlayEncoder
- (BOOL)encoder { return NO; }
@end

static bool aac_format_read(void *context, int32_t *frames, size_t count, PhemiosPcmInfo *info, char *error, size_t size) {
    (void)context; (void)frames; (void)count; (void)error; (void)size;
    *info = (PhemiosPcmInfo){44100, 2, 3, 0, 1, 0, 0, 32};
    return true;
}
static void aac_startup_refusal_names_the_selected_encoder(void) {
    PhemiosPresentation *session = [RefusingAirPlayEncoder new];
    session.airplay = YES; session.airplayAac = YES; session.audioOnly = YES;
    session.pcmRead = aac_format_read;
    assert(![session prepareNativeAudio]);
    assert([session.failure containsString:@"AAC"]);
}
static void native_airplay_startup_ready(void *context, const char *json) {
    PhemiosPresentation *session = (__bridge PhemiosPresentation *)context;
    assert(strstr(json, "ready"));
    @synchronized(session) {
        double time = session.videoTrack.mediaTime;
        fprintf(stderr, "Native %s ready with %lu segments and %.3f encoded seconds (%u Hz, %u channels)\n",
            session.airplayAac ? "AAC" : "ALAC", session.videoTrack.segments.count, time, session.pcmFormat.rate, session.pcmFormat.channels);
        assert(session.videoTrack.segments.count >= 6 && time >= 3 && time <= 4.0);
    }
}
static int32_t word(size_t frame, uint32_t channel, uint32_t bits) {
    int32_t value = (int32_t)((channel + 1) * 0x1000001 + (frame % 10007) * 19);
    if (bits == 24) value &= ~255;
    value = frame % 2 ? -value : value;
    static const int32_t edges[] = {INT32_MIN, INT32_MAX, 1, -1, 0, 0x7fffff00, -0x7fffff00, 257};
    if (frame % 997 < 8) { value = edges[(frame + channel) % 8]; if (bits == 24) value &= ~255; }
    return value;
}
static void encode_roundtrip(uint32_t rate, uint32_t channels, uint32_t mask, NSString *directory, BOOL video, BOOL cast, uint32_t bits, BOOL airplayAac) {
    PhemiosPresentation *session = [PhemiosPresentation new]; session.airplay = !cast; session.audioOnly = !video; session.airplayAac = airplayAac;
    session.pcmRead = dummy_read; session.pcmFormat = (PhemiosPcmInfo){rate, channels, mask, 0, 1, 0, 0, bits};
    if (!cast) { session.replyContext = (__bridge void *)session; session.reply = native_airplay_startup_ready; }
    BOOL started = [session encoder];
    if (!started) fprintf(stderr,"Encoder start failed %u Hz %u channels %u bits cast=%d flac=%d: %s\n",rate,channels,bits,cast,session.flac!=nil,session.writer.error.description.UTF8String?:"none");
    assert(started);
    const size_t frames = (size_t)rate * 4;
    int32_t source[8192 * 8];
    for (size_t tick = 0; tick < 240; tick++) { @autoreleasepool {
        size_t start = tick * rate / 60, block = (tick + 1) * rate / 60 - start;
        assert(block <= 8192);
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:5];
        while ((!session.audio.readyForMoreMediaData || (video && !session.video.readyForMoreMediaData)) && deadline.timeIntervalSinceNow > 0) usleep(1000);
        assert(session.audio.readyForMoreMediaData);
        for (size_t f = 0; f < block; f++) for (uint32_t c = 0; c < channels; c++) source[f * 8 + c] = word(start + f, c, bits);
        const size_t cuts[] = {1, 17, 511, 4096};
        for (size_t offset = 0, cut = 0; offset < block; cut++) {
            size_t count = MIN(block - offset, cuts[cut % 4]);
            CMTime time = CMTimeMake((int64_t)(start + offset), rate);
            while (!session.audio.readyForMoreMediaData && deadline.timeIntervalSinceNow > 0) usleep(1000);
            assert(session.audio.readyForMoreMediaData);
            if (cast) assert([session appendNativeFrames:source + offset * 8 count:count at:time]);
            else {
                CMSampleBufferRef sample = presentation_native_pcm(time, rate, channels, mask, count, source + offset * 8);
                assert(sample && [session.audio appendSampleBuffer:sample]); CFRelease(sample);
            }
            offset += count;
        }
        if (video && tick % 2 == 0) {
            CVPixelBufferRef image = NULL; assert(CVPixelBufferPoolCreatePixelBuffer(NULL, session.pixels.pixelBufferPool, &image) == kCVReturnSuccess);
            CVPixelBufferLockBaseAddress(image, 0); memset(CVPixelBufferGetBaseAddress(image), 42, CVPixelBufferGetBytesPerRow(image) * CVPixelBufferGetHeight(image)); CVPixelBufferUnlockBaseAddress(image, 0);
            assert([session.pixels appendPixelBuffer:image withPresentationTime:CMTimeMake((int64_t)tick, 60)]); CVPixelBufferRelease(image);
        }
    } }
    if (cast) {
        assert([session.flac finish]);
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:5];
        while (session.flac.packets.count && deadline.timeIntervalSinceNow > 0) { assert([session.flac drain:session.audio]); usleep(1000); }
        assert(!session.flac.packets.count);
    }
    [session.audio markAsFinished]; if (video) [session.video markAsFinished];
    dispatch_semaphore_t done = dispatch_semaphore_create(0); [session.writer finishWritingWithCompletionHandler:^{ dispatch_semaphore_signal(done); }];
    assert(dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)) == 0);
    if(session.failure || session.writer.error) fprintf(stderr, "%s; %s\n", session.failure.UTF8String ?: "", session.writer.error.description.UTF8String ?: "");
    assert(!session.failure && session.writer.status == AVAssetWriterStatusCompleted);
    if (!cast) assert(!session.reply);
    NSString *name = cast ? [NSString stringWithFormat:@"cast-%u-%u-%u.mp4",rate,channels,bits] : [NSString stringWithFormat:@"%u-%u%@.mp4",rate,channels,video ? @"-video" : @""];
    if (airplayAac) name = [@"airplay-aac-" stringByAppendingString:name];
    for (NSUInteger which = 0; which < (cast ? 2u : 1u); which++) {
        BOOL audio = cast && which == 0; PhemiosHlsTrack *track = audio ? session.audioTrack : session.videoTrack;
        NSString *initialization = audio ? @"audio-init.mp4" : @"init.mp4";
        NSMutableData *movie = [NSMutableData data]; @synchronized(session) {
            assert(session.resources[initialization] && track.sequence); [movie appendData:session.resources[initialization]];
            for (NSUInteger n = 0; n < track.sequence; n++) { NSData *data = session.resources[[NSString stringWithFormat:@"%@segment-%lu.m4s",audio ? @"audio-" : @"",(unsigned long)n]]; assert(data); [movie appendData:data]; }
        }
        NSString *filename = cast && !audio ? [[name stringByDeletingPathExtension] stringByAppendingString:@"-video.mp4"] : name;
        assert([movie writeToFile:[directory stringByAppendingPathComponent:filename] atomically:NO]);
    }
    NSString *hls = [directory stringByAppendingPathComponent:[name stringByDeletingPathExtension]];
    assert([[NSFileManager defaultManager] createDirectoryAtPath:hls withIntermediateDirectories:NO attributes:nil error:nil]);
    @synchronized(session) { for (NSString *key in session.resources) assert([session.resources[key] writeToFile:[hls stringByAppendingPathComponent:key] atomically:NO]); }
    if (cast) {
        NSString *master = [[NSString alloc] initWithData:session.resources[@"index.m3u8"] encoding:NSUTF8StringEncoding];
        assert([master containsString:@",fLaC\""]); assert(![master containsString:@"mp4a.40.2"]);
    }
    printf("%s native %u Hz, %u channels, %u input bits, %zu frames%s\n", cast ? "FLAC" : airplayAac ? "AAC" : "ALAC", rate, channels, bits, frames, video ? " with 1080p video" : "");
    [session stop];
}
static void roundtrip(uint32_t rate, uint32_t channels, uint32_t mask, NSString *directory, BOOL video, BOOL cast, uint32_t bits) {
    encode_roundtrip(rate, channels, mask, directory, video, cast, bits, NO);
}
static int collected(void *context, const uint8_t *packet, size_t bytes, unsigned frames) {
    (void)packet; assert(bytes && bytes <= 256 * 1024); *(unsigned *)context += frames; return 1;
}
static void bounded_encoder_rejects_rounding_and_partial_consumption(void) {
    assert(!aede_flac_encoder_new(0, 2, 24)); assert(!aede_flac_encoder_new(44100, 9, 24));
    void *encoder = aede_flac_encoder_new(44100, 2, 24); assert(encoder);
    int32_t frames[17 * 8] = {0}; unsigned count = 0;
    frames[8] = 1; assert(!aede_flac_encoder_push(encoder, frames, 2, collected, &count));
    frames[8] = 0; assert(!aede_flac_encoder_push(encoder, frames, 8193, collected, &count));
    assert(aede_flac_encoder_push(encoder, frames, 17, collected, &count)); assert(aede_flac_encoder_finish(encoder, collected, &count));
    assert(count == 17); assert(!aede_flac_encoder_push(encoder, frames, 1, collected, &count));
    aede_flac_encoder_free(encoder);
}

static bool next_format_read(void *context, int32_t *frames, size_t count, PhemiosPcmInfo *info, char *error, size_t size) {
    (void)context; (void)error; (void)size;
    *info=(PhemiosPcmInfo){96000,6,0x3f,0,2,0,0,32};
    if(count){memset(frames,0,8*sizeof(int32_t));info->frames=1;}
    return true;
}
static void transition_release(void *context) { (*(unsigned *)context)++; }
static void a_changed_native_format_retains_the_same_live_presentation(NSString *directory, BOOL video) {
    PhemiosPresentation *session=[PhemiosPresentation new];
    unsigned released=0;
    session.airplay=YES; session.audioOnly=!video; session.pcmRead=next_format_read;
    session.pcmContext=&released; session.pcmRelease=transition_release;
    session.pcmFormat=(PhemiosPcmInfo){44100,2,3,0,1,0,0,32};
    assert([session encoder]);
    int32_t frames[8192*8]={0};
    AVAssetWriter *previous=session.writer;
    for(NSUInteger generation=0;generation<2;generation++) {
        uint32_t rate=generation ? 96000 : 44100, channels=generation ? 6 : 2;
        for(size_t tick=0;tick<120;tick++) { @autoreleasepool {
            size_t start=tick*rate/60, count=(tick+1)*rate/60-start;
            NSDate *deadline=[NSDate dateWithTimeIntervalSinceNow:5];
            while((!session.audio.readyForMoreMediaData || (video && !session.video.readyForMoreMediaData)) && deadline.timeIntervalSinceNow>0) usleep(1000);
            assert(session.audio.readyForMoreMediaData && (!video || session.video.readyForMoreMediaData));
            for(size_t f=0;f<count;f++) for(uint32_t c=0;c<channels;c++) frames[f*8+c]=word(start+f,c,32);
            assert([session appendNativeFrames:frames count:count at:CMTimeMake((int64_t)start,rate)]);
            if(video && tick%2==0) {
                CVPixelBufferRef image=NULL;
                assert(CVPixelBufferPoolCreatePixelBuffer(NULL,session.pixels.pixelBufferPool,&image)==kCVReturnSuccess);
                CVPixelBufferLockBaseAddress(image,0); memset(CVPixelBufferGetBaseAddress(image),42,CVPixelBufferGetBytesPerRow(image)*CVPixelBufferGetHeight(image)); CVPixelBufferUnlockBaseAddress(image,0);
                assert([session.pixels appendPixelBuffer:image withPresentationTime:CMTimeMake((int64_t)tick,60)]); CVPixelBufferRelease(image);
            }
        } }
        if(!generation) {
            [session drainNativeAudio];
            NSDate *deadline=[NSDate dateWithTimeIntervalSinceNow:5];
            while(!session.retired && session.pcmFormat.rate!=96000 && deadline.timeIntervalSinceNow>0) usleep(1000);
            // Production PCM appends run on this queue, after the complete encoder rollover.
            dispatch_sync(session.queue, ^{});
            assert(!session.retired && !session.failure && released==0);
            assert(session.pcmFormat.rate==96000 && session.pcmFormat.channels==6 && session.pcmFormat.mask==0x3f);
            NSUInteger resources=session.resources.count;
            [session assetWriter:previous didOutputSegmentData:[NSData dataWithBytes:"stale" length:5] segmentType:AVAssetSegmentTypeInitialization segmentReport:nil];
            assert(session.resources.count==resources && !session.failure);
        }
    }
    [session.audio markAsFinished]; if(video) [session.video markAsFinished];
    dispatch_semaphore_t done=dispatch_semaphore_create(0);
    [session.writer finishWritingWithCompletionHandler:^{dispatch_semaphore_signal(done);}];
    assert(dispatch_semaphore_wait(done,dispatch_time(DISPATCH_TIME_NOW,5*NSEC_PER_SEC))==0);
    NSString *playlist=[[NSString alloc] initWithData:session.resources[@"index.m3u8"] encoding:NSUTF8StringEncoding];
    assert([playlist containsString:@"#EXT-X-DISCONTINUITY\n"]);
    assert([playlist containsString:@"init-1.mp4"] && session.resources[@"init.mp4"] && session.resources[@"init-1.mp4"]);
    NSString *hls=[directory stringByAppendingPathComponent:video ? @"transition-video" : @"transition"];
    assert([[NSFileManager defaultManager] createDirectoryAtPath:hls withIntermediateDirectories:NO attributes:nil error:nil]);
    for(NSUInteger generation=0;generation<2;generation++) {
        NSString *initialization=generation ? @"init-1.mp4" : @"init.mp4";
        NSMutableData *movie=[NSMutableData dataWithData:session.resources[initialization]];
        for(NSDictionary *row in [session.videoTrack.retained arrayByAddingObjectsFromArray:session.videoTrack.segments]) {
            if([row[@"initialization"] isEqualToString:initialization]) [movie appendData:session.resources[row[@"name"]]];
        }
        NSString *name=[NSString stringWithFormat:@"transition-%u-%u%@.mp4",generation ? 96000u : 44100u,generation ? 6u : 2u,video ? @"-video" : @""];
        assert([movie writeToFile:[directory stringByAppendingPathComponent:name] atomically:NO]);
    }
    for(NSString *key in session.resources) assert([session.resources[key] writeToFile:[hls stringByAppendingPathComponent:key] atomically:NO]);
    assert(released==0); [session stop];
    NSDate *deadline=[NSDate dateWithTimeIntervalSinceNow:5];
    while(!released && deadline.timeIntervalSinceNow>0) usleep(1000);
    assert(released==1);
}

int main(int argc, const char **argv) { @autoreleasepool {
    bounded_encoder_rejects_rounding_and_partial_consumption();
    aac_startup_refusal_names_the_selected_encoder();
    assert(argc == 2); NSString *directory = [NSString stringWithUTF8String:argv[1]];
    a_changed_native_format_retains_the_same_live_presentation(directory, NO);
    a_changed_native_format_retains_the_same_live_presentation(directory, YES);
    assert(!presentation_alac_layout(0x63f)); assert(!presentation_alac_layout(0x60f));
    roundtrip(22050, 2, 3, directory, NO, NO, 32);
    roundtrip(44100, 1, 1, directory, NO, NO, 32);
    roundtrip(44100, 2, 3, directory, NO, NO, 32);
    encode_roundtrip(44100, 1, 1, directory, NO, NO, 32, YES);
    encode_roundtrip(44100, 2, 3, directory, NO, NO, 32, YES);
    encode_roundtrip(48000, 2, 3, directory, YES, NO, 32, YES);
    roundtrip(48000, 3, 7, directory, NO, NO, 32);
    roundtrip(48000, 4, 0x107, directory, NO, NO, 32);
    roundtrip(48000, 5, 0x37, directory, NO, NO, 32);
    roundtrip(96000, 6, 0x3f, directory, NO, NO, 32);
    roundtrip(192000, 2, 3, directory, YES, NO, 32);
    roundtrip(11025, 2, 3, directory, YES, YES, 24);
    roundtrip(44100, 1, 1, directory, YES, YES, 24);
    roundtrip(44100, 2, 3, directory, YES, YES, 24);
    roundtrip(48000, 4, 0x33, directory, YES, YES, 24);
    roundtrip(48000, 3, 7, directory, YES, YES, 24);
    roundtrip(48000, 5, 0x607, directory, YES, YES, 24);
    roundtrip(96000, 6, 0x60f, directory, YES, YES, 24);
    roundtrip(192000, 8, 0x63f, directory, YES, YES, 32);
    roundtrip(384000, 2, 3, directory, YES, YES, 32);
    assert(!presentation_flac_format((PhemiosPcmInfo){96000,6,0x3f,0,0,0,0,24}));
    assert(!presentation_flac_format((PhemiosPcmInfo){96000,6,3,0,0,0,0,24}));
    assert(!presentation_native_format((PhemiosPcmInfo){384000, 2, 3, 0, 0, 0, 0, 32}));
    assert(!presentation_native_format((PhemiosPcmInfo){48000, 6, 3, 0, 0, 0, 0, 32}));
} return 0; }
