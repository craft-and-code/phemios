// Explicit window-only capture. Apple owns capture permission, encoding and AirPlay pairing.
#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <AVFoundation/AVFoundation.h>
#import <AVKit/AVKit.h>
#import <CoreImage/CoreImage.h>
#import <WebKit/WebKit.h>
#import <AudioToolbox/AudioToolbox.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <unistd.h>
#include <stdlib.h>
#include <string.h>

static const size_t presentation_width = 1920, presentation_height = 1080;

// AVFoundation emits one avcC decoder record in its bounded initialization segment.
// Read its actual RFC 6381 profile/compatibility/level rather than guessing a decoder profile.
static NSString *presentation_avc_codec(NSData *initialization) {
    if (initialization.length < 12 || initialization.length > 8 * 1024 * 1024) return nil;
    NSRange record = [initialization rangeOfData:[@"avcC" dataUsingEncoding:NSASCIIStringEncoding] options:0 range:NSMakeRange(0, initialization.length)];
    if (record.location == NSNotFound || record.location < 4 || record.location > initialization.length - 8) return nil;
    const uint8_t *bytes = initialization.bytes;
    NSUInteger start = record.location - 4;
    uint32_t size = ((uint32_t)bytes[start] << 24) | ((uint32_t)bytes[start + 1] << 16) | ((uint32_t)bytes[start + 2] << 8) | bytes[start + 3];
    if (size < 12 || size > initialization.length - start || bytes[record.location + 4] != 1 || !bytes[record.location + 5] || !bytes[record.location + 7]) return nil;
    return [NSString stringWithFormat:@"avc1.%02X%02X%02X", (unsigned)bytes[record.location + 5], (unsigned)bytes[record.location + 6], (unsigned)bytes[record.location + 7]];
}

// A fixed PCM input format lets the encoder switch between captured sound and idle silence.
static CMSampleBufferRef presentation_pcm(CMTime time, size_t frames, const float *samples) {
    if (!frames || frames > 8192) return NULL;
    AudioStreamBasicDescription format = {48000, kAudioFormatLinearPCM, kAudioFormatFlagIsFloat | kAudioFormatFlagIsPacked, 8, 1, 8, 2, 32, 0};
    CMAudioFormatDescriptionRef description = NULL; CMBlockBufferRef data = NULL; CMSampleBufferRef buffer = NULL;
    size_t bytes = frames * 2 * sizeof(float);
    OSStatus status = CMAudioFormatDescriptionCreate(NULL, &format, 0, NULL, 0, NULL, NULL, &description);
    if (status == noErr) status = CMBlockBufferCreateWithMemoryBlock(NULL, NULL, bytes, NULL, NULL, 0, bytes, 0, &data);
    if (status == noErr) status = samples ? CMBlockBufferReplaceDataBytes(samples, data, 0, bytes) : CMBlockBufferFillDataBytes(0, data, 0, bytes);
    if (status == noErr) status = CMAudioSampleBufferCreateReadyWithPacketDescriptions(NULL, data, description, frames, time, NULL, &buffer);
    if (data) CFRelease(data); if (description) CFRelease(description);
    return status == noErr ? buffer : NULL;
}
#include "presentation_audio.h"
#include "media_audio.h"
typedef void (*PresentationReply)(void *, const char *);
@interface PhemiosPresentation : NSObject <SCStreamOutput, SCStreamDelegate, AVAssetWriterDelegate, AVRoutePickerViewDelegate>
@property SCStream *stream;
@property PhemiosPresentationAudio *sound;
@property AVAssetWriter *writer;
@property AVAssetWriterInput *video;
@property AVAssetWriterInput *audio;
@property AVAssetWriterInputPixelBufferAdaptor *pixels;
@property dispatch_queue_t queue;
@property dispatch_source_t clock;
@property NSMutableDictionary<NSString *, NSData *> *resources;
@property NSMutableArray<NSDictionary *> *segments;
@property NSMutableArray<NSDictionary *> *retainedSegments;
@property double mediaTime;
@property double longestPlaylist;
@property AVPlayer *player;
@property(weak) NSWindow *window;
@property(weak) NSWindow *captureWindow;
@property AVRoutePickerView *picker;
@property NSURL *url;
@property NSString *failure;
@property uint64_t identifier;
@property NSUInteger sequence;
@property CMTime epoch;
@property CMTime audioEnd;
@property CMTime lastAudio;
- (void)silenceUntil:(CMTime)time;
@property CVPixelBufferRef frame;
@property(atomic) BOOL retired;
@property BOOL airplay;
@property BOOL audioOnly;
@property BOOL playbackOnly;
@property CGRect crop;
@property CIContext *imageContext;
@property id resizeObserver;
@property BOOL airplayStarted;
@property WKPreferences *mainPreferences;
@property NSInteger previousSchedulingPolicy;
@property BOOL choosingRoute;
@property NSUInteger routeAttempt;
@property BOOL cancelled;
@property void *replyContext;
@property PresentationReply reply;
- (BOOL)airplayActive;
- (void)stop;
- (void)openAirplay:(NSPoint)anchor;
- (void)finish:(NSString *)error;
@end
static PhemiosPresentation *current;
static PhemiosPresentation *held_presentation(void) {
    @synchronized(PhemiosPresentation.class) { return current; }
}
@implementation PhemiosPresentation
- (instancetype)init {
    self = [super init];
    if (self) {
        _queue = dispatch_queue_create("fr.craftandcode.phemios.presentation", DISPATCH_QUEUE_SERIAL);
        _resources = [NSMutableDictionary dictionary]; _segments = [NSMutableArray array]; _retainedSegments = [NSMutableArray array];
        _epoch = kCMTimeInvalid; _audioEnd = kCMTimeZero; _lastAudio = kCMTimeInvalid;
    }
    return self;
}
- (void)finish:(NSString *)error {
    PresentationReply reply; void *context;
    @synchronized(self) {
        reply = self.reply; context = self.replyContext; self.reply = NULL; self.replyContext = NULL;
        if (error && !self.failure) self.failure = error;
    }
    if (reply) {
        NSDictionary *result = error ? @{ @"error": error } : @{ @"ready": @YES };
        NSData *json = [NSJSONSerialization dataWithJSONObject:result options:0 error:nil];
        NSString *text = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
        reply(context, text.UTF8String);
    }
    if (error) [self stop];
}
- (BOOL)encoder {
    if (self.playbackOnly) self.imageContext = [CIContext contextWithOptions:@{kCIContextWorkingColorSpace: NSNull.null}];
    self.writer = [[AVAssetWriter alloc] initWithContentType:UTTypeMPEG4Movie];
    self.writer.outputFileTypeProfile = AVFileTypeProfileMPEG4AppleHLS;
    self.writer.preferredOutputSegmentInterval = CMTimeMake(1, 2);
    self.writer.initialSegmentStartTime = kCMTimeZero;
    self.writer.delegate = self;
    if (!self.audioOnly) {
    self.video = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo outputSettings:@{
        AVVideoCodecKey: AVVideoCodecTypeH264, AVVideoWidthKey: @(presentation_width), AVVideoHeightKey: @(presentation_height),
        AVVideoCompressionPropertiesKey: @{ AVVideoAverageBitRateKey: @8000000,
            AVVideoMaxKeyFrameIntervalKey: @15, AVVideoExpectedSourceFrameRateKey: @30,
            AVVideoProfileLevelKey: AVVideoProfileLevelH264MainAutoLevel, AVVideoAllowFrameReorderingKey: @NO }}];
    self.video.expectsMediaDataInRealTime = YES;
    self.pixels = [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:self.video sourcePixelBufferAttributes:@{(NSString *)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)}];
    if (![self.writer canAddInput:self.video]) return NO;
    [self.writer addInput:self.video];
    }
    self.audio = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio outputSettings:@{
        AVFormatIDKey: @(kAudioFormatMPEG4AAC), AVSampleRateKey: @48000,
        AVNumberOfChannelsKey: @2, AVEncoderBitRateKey: @192000 }];
    self.audio.expectsMediaDataInRealTime = YES;
    if (![self.writer canAddInput:self.audio]) return NO;
    [self.writer addInput:self.audio];
    if (![self.writer startWriting]) return NO;
    [self.writer startSessionAtSourceTime:kCMTimeZero];
    return YES;
}
- (void)begin:(CGWindowID)window {
    if (@available(macOS 13, *)) {
        void (^prepare)(SCWindow *) = ^(SCWindow *selected) {
            dispatch_async(self.queue, ^{
                if (self.retired) return;
                self.sound = [PhemiosPresentationAudio new];
                NSString *audioError = [self.sound start];
                if (audioError) { [self finish:audioError]; return; }
                if (![self encoder]) { [self finish:@"Impossible de préparer le flux vidéo du Mac."]; return; }
                SCContentFilter *filter = selected ? [[SCContentFilter alloc] initWithDesktopIndependentWindow:selected] : nil;
                SCStreamConfiguration *config = [SCStreamConfiguration new];
                config.width = presentation_width; config.height = presentation_height; config.pixelFormat = kCVPixelFormatType_32BGRA;
                config.scalesToFit = YES;
                if (@available(macOS 14, *)) config.ignoreShadowsSingleWindow = YES;
                config.minimumFrameInterval = CMTimeMake(1, 30); config.queueDepth = 3; config.showsCursor = NO;
                config.capturesAudio = NO; config.excludesCurrentProcessAudio = NO;
                config.sampleRate = 48000; config.channelCount = 2;
                if (@available(macOS 15, *)) config.captureMicrophone = NO;
                if (!self.audioOnly) self.stream = [[SCStream alloc] initWithFilter:filter configuration:config delegate:self];
                NSError *failure = nil;
                if (!self.audioOnly && ![self.stream addStreamOutput:self type:SCStreamOutputTypeScreen sampleHandlerQueue:self.queue error:&failure]) {
                    [self finish:@"Impossible de préparer la capture Phémios."]; return;
                }
                [self.stream startCaptureWithCompletionHandler:^(NSError *failure) {
                    if (failure) [self finish:[NSString stringWithFormat:@"Le Mac n’a pas pu démarrer le partage (%@ %ld : %@).", failure.domain, (long)failure.code, failure.localizedDescription]];
                }];
                self.clock = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, self.queue);
                __weak PhemiosPresentation *weak = self;
                dispatch_source_set_timer(self.clock, DISPATCH_TIME_NOW, NSEC_PER_SEC / 30, NSEC_PER_MSEC * 3);
                dispatch_source_set_event_handler(self.clock, ^{
                    PhemiosPresentation *strong = weak;
                    if (!strong || strong.retired) return;
                    NSString *audioError = [strong.sound drain:^(CMSampleBufferRef pcm) { [strong stream:strong.stream didOutputSampleBuffer:pcm ofType:SCStreamOutputTypeAudio]; }];
                    if (audioError) { [strong finish:audioError]; return; }
                    if (!strong.audioOnly && !strong.frame) return;
                    if (!CMTIME_IS_VALID(strong.epoch)) strong.epoch = CMClockGetTime(CMClockGetHostTimeClock());
                    CMTime time = CMTimeSubtract(CMClockGetTime(CMClockGetHostTimeClock()), strong.epoch);
                    if (!CMTIME_IS_VALID(strong.lastAudio) || CMTimeGetSeconds(CMTimeSubtract(time, strong.lastAudio)) >= 0.1) [strong silenceUntil:CMTimeSubtract(time, CMTimeMake(1, 2))];
                    if (!strong.audioOnly && strong.video.readyForMoreMediaData && ![strong.pixels appendPixelBuffer:strong.frame withPresentationTime:time]) [strong finish:@"L’encodage de la présentation a échoué."];
                });
                dispatch_resume(self.clock);
            });
        };
        if (self.audioOnly) prepare(nil);
        else {
        void (^selectedContent)(SCShareableContent *, NSError *) = ^(SCShareableContent *content, NSError *error) {
            if (self.retired) return;
            SCWindow *selected = nil;
            for (SCWindow *candidate in content.windows) {
                if (candidate.windowID == window && candidate.owningApplication.processID == getpid()) { selected = candidate; break; }
            }
            if (error) { [self finish:[NSString stringWithFormat:@"Le Mac ne permet pas d’énumérer les fenêtres à partager (%@ %ld : %@).", error.domain, (long)error.code, error.localizedDescription]]; return; }
            if (!selected) { [self finish:@"La fenêtre de présentation n’apparaît pas dans les fenêtres partageables du Mac. Relancez le partage."]; return; }
            prepare(selected);
        };
        if (@available(macOS 14.4, *)) [SCShareableContent getCurrentProcessShareableContentWithCompletionHandler:selectedContent];
        else [SCShareableContent getShareableContentExcludingDesktopWindows:YES onScreenWindowsOnly:NO completionHandler:selectedContent];
        }
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
            if (!self.retired && self.reply) [self finish:@"Le flux de présentation n’a pas pu démarrer. Vérifiez les autorisations de capture du Mac."];
        });
    } else [self finish:@"Le partage de la présentation nécessite macOS 13 ou ultérieur."];
}
- (void)stream:(SCStream *)stream didOutputSampleBuffer:(CMSampleBufferRef)buffer ofType:(SCStreamOutputType)type {
    (void)stream;
    if (self.retired || !CMSampleBufferDataIsReady(buffer)) return;
    if (self.audioOnly && type == SCStreamOutputTypeAudio && !CMTIME_IS_VALID(self.epoch)) self.epoch = CMSampleBufferGetPresentationTimeStamp(buffer);
    if (type == SCStreamOutputTypeScreen && !self.audioOnly) {
        CVPixelBufferRef image = CMSampleBufferGetImageBuffer(buffer);
        if (!image) return;
        if (!CMTIME_IS_VALID(self.epoch)) self.epoch = CMSampleBufferGetPresentationTimeStamp(buffer);
        CVPixelBufferRef next = NULL;
        if (self.playbackOnly) {
            NSArray *attachments = (__bridge NSArray *)CMSampleBufferGetSampleAttachmentsArray(buffer, NO);
            NSDictionary *info = attachments.firstObject;
            if ([info[SCStreamFrameInfoStatus] integerValue] != SCFrameStatusComplete) return;
            next = [self cropFrame:image info:info];
            if (!next) { [self finish:@"Le cadrage de la vue Lecture n’est pas disponible."]; return; }
        } else next = CVPixelBufferRetain(image);
        if (self.frame) CVPixelBufferRelease(self.frame);
        self.frame = next;
    } else if (type == SCStreamOutputTypeAudio && CMTIME_IS_VALID(self.epoch) && self.audio.readyForMoreMediaData) {
        const AudioStreamBasicDescription *format = CMAudioFormatDescriptionGetStreamBasicDescription(CMSampleBufferGetFormatDescription(buffer));
        CMItemCount count = CMSampleBufferGetNumSamples(buffer);
        if (!format || format->mFormatID != kAudioFormatLinearPCM || !(format->mFormatFlags & kAudioFormatFlagIsFloat) || format->mBitsPerChannel != 32 || format->mSampleRate != 48000 || format->mChannelsPerFrame != 2 || count <= 0 || count > 8192) {
            [self finish:@"Format de capture audio du Mac indisponible."]; return;
        }
        BOOL noninterleaved = (format->mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0;
        if ((format->mFormatFlags & kAudioFormatFlagIsBigEndian) || format->mBytesPerFrame != (noninterleaved ? 4u : 8u) || format->mFramesPerPacket != 1) {
            [self finish:@"Format de capture audio du Mac indisponible."]; return;
        }
        CMTime time = CMTimeSubtract(CMSampleBufferGetPresentationTimeStamp(buffer), self.epoch);
        if (!CMTIME_IS_NUMERIC(time)) { [self finish:@"Horloge de capture audio du Mac indisponible."]; return; }
        self.lastAudio = time;
        double overlap = CMTimeGetSeconds(CMTimeSubtract(self.audioEnd, time));
        if (overlap >= (double)count / 48000) return;
        size_t skip = overlap > 0 ? (size_t)ceil(overlap * 48000) : 0;
        if (skip >= (size_t)count) return;
        size_t needed = 0;
        OSStatus status = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(buffer, &needed, NULL, 0, NULL, NULL, 0, NULL);
        AudioBufferList *list = status == noErr && needed >= sizeof(AudioBufferList) && needed <= sizeof(AudioBufferList) + sizeof(AudioBuffer) ? calloc(1, needed) : NULL;
        CMBlockBufferRef retained = NULL;
        if (list) status = CMSampleBufferGetAudioBufferListWithRetainedBlockBuffer(buffer, NULL, list, needed, NULL, NULL, kCMSampleBufferFlag_AudioBufferList_Assure16ByteAlignment, &retained);
        if (!list || status != noErr) { free(list); if (retained) CFRelease(retained); [self finish:@"Capture audio du Mac illisible."]; return; }
        BOOL planar = (format->mFormatFlags & kAudioFormatFlagIsNonInterleaved) != 0;
        BOOL valid = list->mNumberBuffers == (planar ? 2u : 1u);
        for (UInt32 index = 0; valid && index < list->mNumberBuffers; index++) {
            valid = list->mBuffers[index].mData != NULL && list->mBuffers[index].mDataByteSize >= (size_t)count * sizeof(float) * (planar ? 1 : 2);
        }
        float *samples = valid ? malloc(((size_t)count - skip) * 2 * sizeof(float)) : NULL;
        if (samples) {
            for (size_t frame = skip; frame < (size_t)count; frame++) for (size_t channel = 0; channel < 2; channel++) {
                const float *input = list->mBuffers[planar ? channel : 0].mData;
                samples[(frame - skip) * 2 + channel] = input[planar ? frame : frame * 2 + channel];
            }
            time = CMTimeAdd(time, CMTimeMake((int64_t)skip, 48000));
            CMSampleBufferRef pcm = presentation_pcm(time, (size_t)count - skip, samples);
            free(samples);
            if (pcm) {
                if (![self.audio appendSampleBuffer:pcm]) [self finish:@"L’encodage du son de la présentation a échoué."];
                else self.audioEnd = CMTimeAdd(time, CMTimeMake(count - (int64_t)skip, 48000));
                CFRelease(pcm);
            } else [self finish:@"Préparation du son de la présentation impossible."];
        } else [self finish:@"Capture audio du Mac illisible."];
        free(list);
        if (retained) CFRelease(retained);
    }
}
// Window streams ignore SCStreamConfiguration.sourceRect. Crop their declared content,
// excluding titlebar/letterboxing, before handing a 16:9 surface to the encoder.
- (CVPixelBufferRef)cropFrame:(CVPixelBufferRef)frame info:(NSDictionary *)info {
    CGRect content;
    id rect = info[SCStreamFrameInfoContentRect];
    double scale = [info[SCStreamFrameInfoScaleFactor] doubleValue];
    if (![rect isKindOfClass:NSDictionary.class] || !CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)rect, &content) || !isfinite(scale) || scale <= 0) return NULL;
    content = CGRectApplyAffineTransform(content, CGAffineTransformMakeScale(scale, scale));
    CGRect crop = CGRectMake(content.origin.x + self.crop.origin.x * content.size.width,
        content.origin.y + self.crop.origin.y * content.size.height,
        self.crop.size.width * content.size.width, self.crop.size.height * content.size.height);
    CGRect bounds = CGRectMake(0, 0, CVPixelBufferGetWidth(frame), CVPixelBufferGetHeight(frame));
    if (CGRectIsEmpty(crop) || !CGRectContainsRect(CGRectInset(bounds, -1, -1), crop)) return NULL;
    // ScreenCaptureKit metadata starts at the top; Core Image starts at the bottom.
    crop.origin.y = bounds.size.height - CGRectGetMaxY(crop);
    CVPixelBufferRef output = NULL;
    if (CVPixelBufferPoolCreatePixelBuffer(NULL, self.pixels.pixelBufferPool, &output) != kCVReturnSuccess) return NULL;
    CIImage *image = [[CIImage imageWithCVPixelBuffer:frame] imageByCroppingToRect:crop];
    image = [image imageByApplyingTransform:CGAffineTransformMakeTranslation(-crop.origin.x, -crop.origin.y)];
    image = [image imageByApplyingTransform:CGAffineTransformMakeScale(presentation_width / crop.size.width, presentation_height / crop.size.height)];
    [self.imageContext render:image toCVPixelBuffer:output bounds:CGRectMake(0, 0, presentation_width, presentation_height) colorSpace:nil];
    return output;
}
- (void)silenceUntil:(CMTime)time {
    // The caller reserves 500 ms for asynchronous captured PCM before filling idle gaps.
    // At most three 33 ms blocks per tick; static/paused views remain a valid live A/V stream.
    for (int index = 0; index < 3 && !self.retired && self.audio.readyForMoreMediaData && CMTimeCompare(self.audioEnd, time) <= 0; index++) {
        CMSampleBufferRef silent = presentation_pcm(self.audioEnd, 1600, NULL);
        if (!silent) { [self finish:@"Préparation du son de la présentation impossible."]; return; }
        BOOL accepted = [self.audio appendSampleBuffer:silent]; CFRelease(silent);
        if (!accepted) { [self finish:@"L’encodage du son de la présentation a échoué."]; return; }
        self.audioEnd = CMTimeAdd(self.audioEnd, CMTimeMake(1600, 48000));
    }
}

- (void)stream:(SCStream *)stream didStopWithError:(NSError *)error {
    (void)stream; (void)error;
    if (!self.retired) [self finish:@"Le Mac a interrompu le partage de la fenêtre Phémios."];
}
- (void)assetWriter:(AVAssetWriter *)writer didOutputSegmentData:(NSData *)data segmentType:(AVAssetSegmentType)type segmentReport:(AVAssetSegmentReport *)report {
    (void)writer;
    if (self.retired) return;
    if (data.length > 8 * 1024 * 1024) { [self finish:@"Le flux de présentation dépasse la taille autorisée."]; return; }
    BOOL ready = NO;
    @synchronized(self) {
        if (type == AVAssetSegmentTypeInitialization) {
            self.resources[@"init.mp4"] = data;
            if (!self.airplay) {
                NSString *codec = presentation_avc_codec(data);
                if (!codec) { [self finish:@"Impossible de décrire le format vidéo produit par le Mac pour Chromecast."]; return; }
                NSString *master = [NSString stringWithFormat:@"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-STREAM-INF:BANDWIDTH=10000000,RESOLUTION=%zux%zu,FRAME-RATE=30.000,CODECS=\"%@,mp4a.40.2\"\nstream.m3u8\n", presentation_width, presentation_height, codec];
                self.resources[@"index.m3u8"] = [master dataUsingEncoding:NSUTF8StringEncoding];
            }
        }
        else {
            NSString *name = [NSString stringWithFormat:@"segment-%lu.m4s", (unsigned long)self.sequence++];
            double duration = 0;
            for (AVAssetSegmentTrackReport *track in report.trackReports) duration = fmax(duration, CMTimeGetSeconds(track.duration));
            // The fixed target never changes during a live playlist (RFC 8216, 6.2.2).
            if (!isfinite(duration) || duration <= 0 || round(duration) > 1) { [self finish:@"Le flux vidéo a été interrompu trop longtemps."]; return; }
            self.mediaTime += duration;
            self.resources[name] = data;
            [self.segments addObject:@{@"name": name, @"duration": @(duration), @"sequence": @(self.sequence - 1)}];
            NSDictionary *removed = nil;
            if (self.segments.count > 8) { removed = self.segments.firstObject; [self.segments removeObjectAtIndex:0]; }
            double window = 0; for (NSDictionary *row in self.segments) window += [row[@"duration"] doubleValue];
            self.longestPlaylist = fmax(self.longestPlaylist, window);
            if (removed) {
                // A receiver may still fetch an URI after it leaves the visible playlist.
                [self.retainedSegments addObject:@{@"name": removed[@"name"], @"expires": @(self.mediaTime + [removed[@"duration"] doubleValue] + self.longestPlaylist)}];
            }
            while (self.retainedSegments.count && [self.retainedSegments.firstObject[@"expires"] doubleValue] <= self.mediaTime) {
                [self.resources removeObjectForKey:self.retainedSegments.firstObject[@"name"]]; [self.retainedSegments removeObjectAtIndex:0];
            }
            NSUInteger bytes = 0; for (NSData *resource in self.resources.allValues) bytes += resource.length;
            if (self.resources.count > 34 || bytes > 64 * 1024 * 1024) { [self finish:@"Le flux de présentation dépasse la mémoire autorisée."]; return; }
            NSMutableString *playlist = [NSMutableString stringWithFormat:@"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:%@\n#EXT-X-INDEPENDENT-SEGMENTS\n#EXT-X-MAP:URI=\"init.mp4\"\n", self.segments.firstObject[@"sequence"]];
            for (NSDictionary *row in self.segments) [playlist appendFormat:@"#EXTINF:%.6f,\n%@\n", [row[@"duration"] doubleValue], row[@"name"]];
            self.resources[self.airplay ? @"index.m3u8" : @"stream.m3u8"] = [playlist dataUsingEncoding:NSUTF8StringEncoding];
            ready = window >= 3 && self.resources[@"init.mp4"] != nil && self.resources[@"index.m3u8"] != nil;
        }
    }
    if (ready) [self finish:nil];
}
- (BOOL)airplayActive {
    // External playback has its own clock. Local timeControlStatus can remain waiting
    // while the television is already decoding and playing the presentation.
    return self.player.externalPlaybackActive && self.player.status != AVPlayerStatusFailed && self.player.currentItem.status != AVPlayerItemStatusFailed;
}
- (void)openAirplay:(NSPoint)anchor {
    NSView *host = self.window.contentView;
    if (self.retired || !NSThread.isMainThread || !host) return;
    self.routeAttempt++;
    if (!self.player) {
        self.player = [AVPlayer playerWithURL:self.url];
        self.player.allowsExternalPlayback = YES;
        self.player.currentItem.preferredForwardBufferDuration = 1;
        self.player.muted = YES;
        [self.player addObserver:self forKeyPath:@"externalPlaybackActive" options:NSKeyValueObservingOptionNew context:NULL];
        [self.player play];
        self.picker = [[AVRoutePickerView alloc] initWithFrame:NSMakeRect(0, 0, 32, 32)];
        self.picker.player = self.player; self.picker.delegate = self;
    }
    CGFloat x = fmax(0, fmin(host.bounds.size.width - 32, anchor.x * host.bounds.size.width - 16));
    CGFloat top = fmax(0, fmin(host.bounds.size.height - 32, anchor.y * host.bounds.size.height - 16));
    CGFloat y = host.isFlipped ? top : host.bounds.size.height - top - 32;
    self.picker.frame = NSMakeRect(x, y, 32, 32); self.picker.hidden = NO;
    [host addSubview:self.picker positioned:NSWindowAbove relativeTo:nil];
    [host layoutSubtreeIfNeeded];
    // The system popover is anchored inside Phémios; no separate native window is created.
    // The native button remains visible if the OS does not expose its accessible press action.
    for (id<NSAccessibility> child in self.picker.accessibilityChildren) {
        if ([child.accessibilityRole isEqualToString:NSAccessibilityButtonRole] && [child respondsToSelector:@selector(accessibilityPerformPress)]) {
            [child accessibilityPerformPress]; break;
        }
    }
}
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object change:(NSDictionary *)change context:(void *)context {
    (void)change; (void)context;
    if ([keyPath isEqualToString:@"externalPlaybackActive"] && object == self.player) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self.retired) return;
            self.player.muted = !self.player.externalPlaybackActive;
            if (self.player.externalPlaybackActive) self.picker.hidden = YES;
            else if (self.airplayStarted && !self.choosingRoute) [self finish:self.player.currentItem.error.localizedDescription ?: self.player.error.localizedDescription ?: @"La connexion AirPlay a été interrompue. Relancez le partage."];
        });
    }
}
- (void)routePickerViewWillBeginPresentingRoutes:(AVRoutePickerView *)picker {
    (void)picker; self.choosingRoute = YES;
}
- (void)routePickerViewDidEndPresentingRoutes:(AVRoutePickerView *)picker {
    self.choosingRoute = NO;
    picker.hidden = YES;
    self.airplayStarted = NO;
    NSUInteger attempt = self.routeAttempt;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        if (!self.retired && attempt == self.routeAttempt && ![self airplayActive]) [self finish:self.player.currentItem.error.localizedDescription ?: self.player.error.localizedDescription ?: @"La connexion AirPlay n’a pas abouti. Vérifiez l’accès du téléviseur au réseau local, puis réessayez."];
    });
}

- (void)stop {
    if (self.retired) return;
    self.retired = YES;
    [self finish:@"Partage arrêté."];
    dispatch_async(dispatch_get_main_queue(), ^{ [self.player pause]; [self.player replaceCurrentItemWithPlayerItem:nil];
        if (self.resizeObserver) [[NSNotificationCenter defaultCenter] removeObserver:self.resizeObserver]; self.resizeObserver = nil;
        if (self.playbackOnly && self.captureWindow != self.window) [self.captureWindow close];
        if (@available(macOS 14, *)) {
            if (self.mainPreferences.inactiveSchedulingPolicy == WKInactiveSchedulingPolicyNone) self.mainPreferences.inactiveSchedulingPolicy = self.previousSchedulingPolicy;
            self.mainPreferences = nil;
        }
        if (self.player) [self.player removeObserver:self forKeyPath:@"externalPlaybackActive"];
        [self.picker removeFromSuperview]; self.picker.player = nil; self.player = nil; self.picker = nil; });
    dispatch_async(self.queue, ^{
        if (self.clock) { dispatch_source_cancel(self.clock); self.clock = nil; }
        [self.sound stop]; self.sound = nil;
        [self.stream stopCaptureWithCompletionHandler:^(NSError *error) { (void)error; }]; self.stream = nil; self.imageContext = nil;
        [self.writer cancelWriting]; self.writer = nil;
        if (self.frame) { CVPixelBufferRelease(self.frame); self.frame = NULL; }
        @synchronized(self) { [self.resources removeAllObjects]; [self.segments removeAllObjects]; [self.retainedSegments removeAllObjects]; }
    });
}
@end

bool phemios_presentation_independent_available(void) { if (@available(macOS 14.2, *)) return true; return false; }
bool phemios_presentation_available(void) { if (@available(macOS 14.2, *)) return true; return false; }
static CGRect presentation_crop(NSRect content, CGFloat windowHeight) {
    CGFloat width = fmin(content.size.width, content.size.height * 16.0 / 9.0);
    CGFloat height = width * 9.0 / 16.0;
    return CGRectMake(content.origin.x + (content.size.width - width) / 2,
        windowHeight - NSMaxY(content) + (content.size.height - height) / 2,
        width, height);
}
static CGRect presentation_playback_rect(NSWindow *window) {
    CGRect rect = presentation_crop([window.contentView convertRect:window.contentView.bounds toView:nil], window.frame.size.height);
    return CGRectMake(rect.origin.x / window.frame.size.width, rect.origin.y / window.frame.size.height,
        rect.size.width / window.frame.size.width, rect.size.height / window.frame.size.height);
}
static WKWebView *presentation_webview(NSView *view) {
    if ([view isKindOfClass:WKWebView.class]) return (WKWebView *)view;
    for (NSView *child in view.subviews) { WKWebView *found = presentation_webview(child); if (found) return found; }
    return nil;
}
bool phemios_presentation_start(uint64_t identifier, void *window, void *sourceWindow, const char *url, bool airplay, bool audioOnly, bool playbackOnly, void *context, PresentationReply reply) {
    if (!NSThread.isMainThread || !window || !sourceWindow || !url || held_presentation()) return false;
    PhemiosPresentation *session = [PhemiosPresentation new]; session.identifier = identifier;
    session.window = (__bridge NSWindow *)window;
    session.captureWindow = (__bridge NSWindow *)sourceWindow;
    if (@available(macOS 14, *)) {
        session.mainPreferences = presentation_webview(session.window.contentView).configuration.preferences;
        session.previousSchedulingPolicy = session.mainPreferences.inactiveSchedulingPolicy;
        session.mainPreferences.inactiveSchedulingPolicy = WKInactiveSchedulingPolicyNone;
    }
    session.url = [NSURL URLWithString:[NSString stringWithUTF8String:url]]; session.airplay = airplay;
    session.audioOnly = audioOnly; session.playbackOnly = playbackOnly;
    if (playbackOnly) {
        session.crop = presentation_playback_rect(session.captureWindow);
        __weak PhemiosPresentation *weak = session;
        session.resizeObserver = [[NSNotificationCenter defaultCenter] addObserverForName:NSWindowDidResizeNotification object:session.captureWindow queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *note) {
            (void)note; PhemiosPresentation *strong = weak;
            if (!strong || strong.retired) return;
            CGRect rect = presentation_playback_rect(strong.captureWindow);
            dispatch_async(strong.queue, ^{
                if (strong.retired) return;
                strong.crop = rect;
            });
        }];
    }
    session.replyContext = context; session.reply = reply;
    @synchronized(PhemiosPresentation.class) { current = session; }
    BOOL needsScreenPermission = YES;
    if (@available(macOS 14.4, *)) needsScreenPermission = NO;
    if (!audioOnly && needsScreenPermission && !CGPreflightScreenCaptureAccess() && !CGRequestScreenCaptureAccess()) {
        [session finish:@"Autorisez Phémios dans Confidentialité et sécurité → Enregistrement de l’écran et des sons du système, puis relancez le partage."];
        return true;
    }
    [session begin:(CGWindowID)session.captureWindow.windowNumber];
    return true;
}
void phemios_presentation_stop(uint64_t identifier) {
    PhemiosPresentation *session;
    @synchronized(PhemiosPresentation.class) { if (current.identifier != identifier) return; session = current; current = nil; }
    [session stop];
}
// Return a malloc-owned immutable copy; the Rust HTTP workers release it with the paired function.
unsigned char *phemios_presentation_read(uint64_t identifier, const char *name, size_t *length) {
    PhemiosPresentation *session = held_presentation(); if (!session || session.identifier != identifier || session.retired || !name || !length) return NULL;
    NSData *data; @synchronized(session) {data = session.resources[[NSString stringWithUTF8String:name]];}
    if (!data || data.length > 8 * 1024 * 1024) return NULL;
    unsigned char *bytes = malloc(data.length); if (!bytes) return NULL;
    memcpy(bytes, data.bytes, data.length); *length = data.length; return bytes;
}
void phemios_presentation_free(void *bytes) { free(bytes); }

bool phemios_presentation_airplay(uint64_t identifier, double x, double y) {
    PhemiosPresentation *session = held_presentation();
    if (!session || session.identifier != identifier || !NSThread.isMainThread || session.retired || !session.window.contentView) return false;
    [session openAirplay:NSMakePoint(x, y)]; return true;
}
char *phemios_presentation_state(uint64_t identifier) {
    PhemiosPresentation *session = held_presentation();
    if (!session || session.identifier != identifier) return strdup("{\"stopped\":true}");
    NSDictionary *state;
    @synchronized(session) {
        if ([session airplayActive]) {
            session.airplayStarted = YES;
            dispatch_async(session.queue, ^{ if (!session.retired) { NSString *error = [session.sound mute]; if (error) [session finish:error]; } });
        }
        state = @{@"stopped": @(session.retired), @"cancelled": @(session.cancelled), @"error": session.failure ?: session.player.currentItem.error.localizedDescription ?: session.player.error.localizedDescription ?: @"", @"external": @([session airplayActive] && session.airplayStarted)};
    }
    NSData *json = [NSJSONSerialization dataWithJSONObject:state options:0 error:nil];
    NSString *text = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding]; return strdup(text.UTF8String);
}

// Called only after the owned Cast receiver acknowledged playback.
void phemios_presentation_remote_audio(uint64_t identifier) {
    PhemiosPresentation *session = held_presentation();
    if (!session || session.identifier != identifier) return;
    dispatch_async(session.queue, ^{ if (!session.retired) { NSString *error = [session.sound mute]; if (error) [session finish:error]; } });
}
