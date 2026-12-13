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
#include "presentation_pcm.h"
#include "presentation_flac.h"
#include "presentation_audio.h"
#include "media_audio.h"
typedef void (*PresentationReply)(void *, const char *);
@interface PhemiosHlsTrack : NSObject
@property NSMutableArray<NSDictionary *> *segments, *retained;
@property NSUInteger sequence;
@property double mediaTime, longest;
@end
@implementation PhemiosHlsTrack
- (instancetype)init { self = [super init]; if (self) { _segments = [NSMutableArray array]; _retained = [NSMutableArray array]; } return self; }
@end
@interface PhemiosPresentation : NSObject <SCStreamOutput, SCStreamDelegate, AVAssetWriterDelegate, AVRoutePickerViewDelegate>
@property SCStream *stream;
@property PhemiosPresentationAudio *sound;
@property void *pcmContext;
@property PhemiosPcmRead pcmRead;
@property PhemiosPcmRelease pcmRelease;
@property PhemiosPcmInfo pcmFormat;
@property PhemiosFlacAudio *flac;
- (BOOL)appendNativeFrames:(const int32_t *)frames count:(size_t)count at:(CMTime)time;
@property uint64_t pcmEpoch;
@property NSUInteger formatGeneration;
@property BOOL rotating;
- (void)rotateNativeAudio:(PhemiosPcmInfo)info;
@property CMTime pcmOrigin;
- (BOOL)prepareNativeAudio;
- (void)drainNativeAudio;
@property AVAssetWriter *writer;
@property AVAssetWriter *audioWriter;
@property AVAssetWriterInput *video;
@property AVAssetWriterInput *audio;
@property AVAssetWriterInputPixelBufferAdaptor *pixels;
@property dispatch_queue_t queue;
@property dispatch_source_t clock;
@property NSMutableDictionary<NSString *, NSData *> *resources;
@property PhemiosHlsTrack *videoTrack, *audioTrack;
@property NSDate *castProgramStart;
@property NSISO8601DateFormatter *castProgramFormatter;
@property AVPlayer *player;
@property(weak) NSWindow *window;
@property(weak) NSWindow *captureWindow;
@property AVRoutePickerView *picker;
@property NSURL *url;
@property NSString *failure;
@property uint64_t identifier;
@property CMTime epoch;
@property CMTime audioEnd;
@property CMTime lastAudio;
@property CMTime lastVideo;
@property CMTime frameTime;
@property BOOL framePending;
- (BOOL)appendVideoAt:(CMTime)host;
- (void)silenceUntil:(CMTime)time;
@property CVPixelBufferRef frame;
@property(atomic) BOOL retired;
@property BOOL airplay;
@property BOOL airplayAac;
@property BOOL audioOnly;
@property BOOL playbackOnly;
@property CGRect crop;
@property NSDictionary *frameInfo;
@property BOOL frameCropped;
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
        _resources = [NSMutableDictionary dictionary]; _videoTrack = [PhemiosHlsTrack new]; _audioTrack = [PhemiosHlsTrack new];
        _epoch = kCMTimeInvalid; _audioEnd = kCMTimeZero; _lastAudio = kCMTimeInvalid; _lastVideo = kCMTimeInvalid; _frameTime = kCMTimeInvalid;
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
    if (self.pcmRead && !self.airplay) {
        self.flac = [[PhemiosFlacAudio alloc] initWithFormat:self.pcmFormat];
        if (!self.flac) return NO;
        self.audio = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio outputSettings:nil sourceFormatHint:self.flac.format];
    } else {
    NSDictionary *settings;
    if (self.airplayAac) {
        settings = @{AVFormatIDKey: @(kAudioFormatMPEG4AAC), AVSampleRateKey: @(self.pcmFormat.rate),
            AVNumberOfChannelsKey: @(self.pcmFormat.channels), AVEncoderBitRateKey: self.pcmFormat.channels == 1 ? @96000 : @192000};
    } else if (self.pcmRead) {
        AudioChannelLayout layout = {0}; layout.mChannelLayoutTag = presentation_alac_layout(self.pcmFormat.mask);
        if (!layout.mChannelLayoutTag) return NO;
        settings = @{AVFormatIDKey: @(kAudioFormatAppleLossless), AVSampleRateKey: @(self.pcmFormat.rate),
            AVNumberOfChannelsKey: @(self.pcmFormat.channels), AVEncoderBitDepthHintKey: @32,
            AVChannelLayoutKey: [NSData dataWithBytes:&layout length:sizeof(layout)]};
    } else settings = @{AVFormatIDKey: @(kAudioFormatMPEG4AAC), AVSampleRateKey: @48000, AVNumberOfChannelsKey: @2, AVEncoderBitRateKey: @192000};
    self.audio = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio outputSettings:settings];
    }
    self.audio.expectsMediaDataInRealTime = YES;
    if (self.flac) {
        // Anchor both writers to the same PCM timeline, even when segment boundaries differ.
        CMTime offset = CMTIME_IS_NUMERIC(self.epoch) ? CMTimeSubtract(self.epoch, CMClockGetTime(CMClockGetHostTimeClock())) : kCMTimeZero;
        self.castProgramStart = [NSDate dateWithTimeIntervalSinceNow:CMTimeGetSeconds(offset)];
        self.castProgramFormatter = [NSISO8601DateFormatter new];
        self.castProgramFormatter.formatOptions = NSISO8601DateFormatWithInternetDateTime | NSISO8601DateFormatWithFractionalSeconds;
        // HLS forbids mixed encode/passthrough in one AVAssetWriter. Use standard alternate audio.
        if (self.audioOnly) return NO;
        self.audioWriter = [[AVAssetWriter alloc] initWithContentType:UTTypeMPEG4Movie];
        self.audioWriter.outputFileTypeProfile = AVFileTypeProfileMPEG4AppleHLS;
        self.audioWriter.preferredOutputSegmentInterval = CMTimeMake(1, 2);
        self.audioWriter.initialSegmentStartTime = kCMTimeZero; self.audioWriter.delegate = self;
        if (![self.audioWriter canAddInput:self.audio]) return NO;
        [self.audioWriter addInput:self.audio];
        if (![self.audioWriter startWriting]) return NO;
        [self.audioWriter startSessionAtSourceTime:kCMTimeZero];
    } else {
        if (![self.writer canAddInput:self.audio]) return NO;
        [self.writer addInput:self.audio];
    }
    if (![self.writer startWriting]) return NO;
    [self.writer startSessionAtSourceTime:kCMTimeZero];
    return YES;
}
- (void)begin:(CGWindowID)window {
    if (@available(macOS 13, *)) {
        void (^prepare)(SCWindow *) = ^(SCWindow *selected) {
            dispatch_async(self.queue, ^{
                if (self.retired) return;
                if (self.pcmRead) {
                    if (self.playbackOnly) self.imageContext = [CIContext contextWithOptions:@{kCIContextWorkingColorSpace: NSNull.null}];
                } else {
                    self.sound = [PhemiosPresentationAudio new];
                    NSString *audioError = [self.sound start];
                    if (audioError) { [self finish:audioError]; return; }
                    if (![self encoder]) { [self finish:@"Impossible de préparer le flux vidéo du Mac."]; return; }
                }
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
                    if (strong.pcmRead) {
                        if (![strong prepareNativeAudio]) return;
                        [strong drainNativeAudio];
                        if (strong.retired || strong.rotating) return;
                    }
                    NSString *audioError = [strong.sound drain:^(CMSampleBufferRef pcm) { [strong stream:strong.stream didOutputSampleBuffer:pcm ofType:SCStreamOutputTypeAudio]; }];
                    if (audioError) { [strong finish:audioError]; return; }
                    if (!strong.audioOnly && (![strong prepareVideoFrame] || !strong.frame)) return;
                    if (!CMTIME_IS_VALID(strong.epoch)) strong.epoch = CMClockGetTime(CMClockGetHostTimeClock());
                    CMTime time = CMTimeSubtract(CMClockGetTime(CMClockGetHostTimeClock()), strong.epoch);
                    if (!CMTIME_IS_VALID(strong.lastAudio) || CMTimeGetSeconds(CMTimeSubtract(time, strong.lastAudio)) >= 0.1) [strong silenceUntil:CMTimeSubtract(time, CMTimeMake(1, 2))];
                    if (!strong.audioOnly && ![strong appendVideoAt:CMClockGetTime(CMClockGetHostTimeClock())]) [strong finish:@"L’encodage de la présentation a échoué."];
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
            if (!self.retired && self.reply) [self finish:self.pcmRead ? @"Aucun format PCM actif. Lancez une lecture puis relancez le partage TV." : @"Le flux de présentation n’a pas pu démarrer. Vérifiez les autorisations de capture du Mac."];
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
        CMTime time = CMSampleBufferGetPresentationTimeStamp(buffer);
        if (!CMTIME_IS_NUMERIC(time)) return;
        if (!CMTIME_IS_VALID(self.epoch)) self.epoch = time;
        CVPixelBufferRef next = NULL;
        if (self.playbackOnly) {
            NSArray *attachments = (__bridge NSArray *)CMSampleBufferGetSampleAttachmentsArray(buffer, NO);
            NSDictionary *info = attachments.firstObject;
            if ([info[SCStreamFrameInfoStatus] integerValue] != SCFrameStatusComplete) return;
            // Keep one latest source frame until the native PCM format creates its encoder.
            // Static windows may not send a second complete frame after that happens.
            self.frameInfo = [info copy]; self.frameCropped = NO;
            next = CVPixelBufferRetain(image);
        } else next = CVPixelBufferRetain(image);
        if (self.frame) CVPixelBufferRelease(self.frame);
        self.frame = next;
        self.frameTime = time; self.framePending = YES;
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
- (BOOL)appendVideoAt:(CMTime)host {
    if (!self.video.readyForMoreMediaData) return YES;
    CMTime now = CMTimeSubtract(host, self.epoch);
    // Capture delivery and crop/encode work can lag the shared PCM host clock.
    // A fresh picture retains its capture timestamp; only an unchanged picture uses the timer.
    CMTime time = self.framePending ? CMTimeMaximum(kCMTimeZero, CMTimeSubtract(self.frameTime, self.epoch)) : now;
    if (!CMTIME_IS_NUMERIC(time) || !CMTIME_IS_NUMERIC(now)) return NO;
    if (CMTimeCompare(time, now) > 0) return YES;
    self.framePending = NO;
    // An idle repeat can already have passed a delayed capture. Never rewind the writer.
    if (CMTIME_IS_VALID(self.lastVideo) && CMTimeCompare(time, self.lastVideo) <= 0) return YES;
    if (![self.pixels appendPixelBuffer:self.frame withPresentationTime:time]) return NO;
    self.lastVideo = time;
    return YES;
}
// Window streams ignore SCStreamConfiguration.sourceRect. Crop their declared content,
// excluding titlebar/letterboxing, before handing a 16:9 surface to the encoder.
- (BOOL)prepareVideoFrame {
    if (!self.frame || !self.playbackOnly || self.frameCropped) return YES;
    if (!self.pixels.pixelBufferPool || !self.imageContext) return NO;
    CVPixelBufferRef next = [self cropFrame:self.frame info:self.frameInfo];
    if (!next) { [self finish:@"Le cadrage de la vue Lecture n’est pas disponible."]; return NO; }
    CVPixelBufferRelease(self.frame); self.frame = next;
    self.frameInfo = nil; self.frameCropped = YES;
    return YES;
}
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
- (BOOL)prepareNativeAudio {
    if (self.rotating) return NO;
    if (self.writer) return YES;
    PhemiosPcmInfo info = {0}; char error[512] = {0};
    if (!self.pcmRead(self.pcmContext, NULL, 0, &info, error, sizeof(error))) {
        [self finish:[NSString stringWithUTF8String:error] ?: @"La sortie PCM TV a été interrompue."]; return NO;
    }
    if (!info.rate) return NO;
    if (self.airplayAac && !presentation_airplay_aac_format(info)) {
        [self finish:@"Le mode AAC AirPlay accepte les sources mono ou stéréo à 44,1 et 48 kHz."]; return NO;
    }
    if (!(self.airplay ? presentation_native_format(info) : presentation_flac_format(info))) {
        [self finish:@"Ce format n’est pas conservé par l’encodeur du partage TV. Le partage est arrêté, sans rééchantillonnage ni mixage stéréo."]; return NO;
    }
    self.pcmFormat = info;
    self.epoch = CMTimeAdd(CMClockGetTime(CMClockGetHostTimeClock()), CMTimeMake(info.offset_ns, 1000000000));
    NSString *aacFailure = self.airplayAac ? @"L’encodeur AAC AirPlay refuse ce format natif." : nil;
    @try { if (![self encoder]) { [self finish:aacFailure ?: @"L’encodeur sans perte refuse la fréquence ou la précision de cette source."]; return NO; } }
    @catch (NSException *exception) { (void)exception; [self finish:aacFailure ?: @"L’encodeur sans perte refuse ce format natif. Aucun rééchantillonnage n’a été appliqué."]; return NO; }
    return YES;
}
- (void)rotateNativeAudio:(PhemiosPcmInfo)info {
    if (self.rotating || self.retired) return;
    if (self.airplayAac && !presentation_airplay_aac_format(info)) {
        [self finish:@"Le nouveau format est incompatible avec le mode AAC AirPlay mono ou stéréo à 44,1 et 48 kHz."]; return;
    }
    if (!self.airplay || !presentation_native_format(info)) {
        [self finish:@"Ce nouveau format n’est pas conservé par l’encodeur du partage TV. Aucun rééchantillonnage ni mixage n’a été appliqué."]; return;
    }
    self.rotating = YES;
    AVAssetWriter *previous = self.writer;
    [self.audio markAsFinished];
    if (self.video) [self.video markAsFinished];
    [previous finishWritingWithCompletionHandler:^{
        dispatch_async(self.queue, ^{
            if (self.retired) return;
            if (previous.status != AVAssetWriterStatusCompleted) {
                [self finish:@"L’encodeur TV n’a pas terminé le format précédent."]; return;
            }
            // Every old fragment is published before its initialization is replaced.
            self.formatGeneration++;
            self.writer = nil; self.audio = nil; self.video = nil; self.pixels = nil;
            self.pcmFormat = info; self.pcmEpoch = 0;
            self.epoch = CMTimeAdd(CMClockGetTime(CMClockGetHostTimeClock()), CMTimeMake(info.offset_ns, 1000000000));
            self.audioEnd = kCMTimeZero; self.lastAudio = kCMTimeInvalid; self.lastVideo = kCMTimeInvalid;
            self.framePending = self.frame != NULL;
            @try { if (![self encoder]) { [self finish:@"L’encodeur TV refuse le nouveau format natif."]; return; } }
            @catch (NSException *exception) { (void)exception; [self finish:@"L’encodeur TV refuse le nouveau format natif."]; return; }
            self.rotating = NO;
        });
    }];
}
- (void)drainNativeAudio {
    if (self.rotating) return;
    PhemiosPcmInfo upcoming = {0}; char error[512] = {0};
    if (!self.pcmRead(self.pcmContext, NULL, 0, &upcoming, error, sizeof(error))) {
        [self finish:[NSString stringWithUTF8String:error] ?: @"La sortie PCM TV a été interrompue."]; return;
    }
    if (upcoming.rate && (upcoming.rate != self.pcmFormat.rate || upcoming.channels != self.pcmFormat.channels || upcoming.mask != self.pcmFormat.mask || upcoming.bits != self.pcmFormat.bits)) {
        [self rotateNativeAudio:upcoming]; return;
    }
    int32_t frames[8192 * 8];
    if (self.flac && ![self.flac drain:self.audio]) { [self finish:@"Le multiplexage FLAC a échoué."]; return; }
    for (unsigned block = 0; block < 8 && !self.retired && self.audio.readyForMoreMediaData && !self.flac.packets.count; block++) {
        PhemiosPcmInfo info = {0}; char error[512] = {0};
        if (!self.pcmRead(self.pcmContext, frames, 8192, &info, error, sizeof(error))) { [self finish:[NSString stringWithUTF8String:error] ?: @"La sortie PCM TV a été interrompue."]; return; }
        if (!info.frames) return;
        if (info.rate != self.pcmFormat.rate || info.channels != self.pcmFormat.channels || info.mask != self.pcmFormat.mask || info.bits != self.pcmFormat.bits || info.frames > 8192) {
            [self finish:@"Le format PCM a changé. Relancez le partage TV pour conserver sa fréquence et ses canaux."]; return;
        }
        CMTime source = CMTimeAdd(CMClockGetTime(CMClockGetHostTimeClock()), CMTimeMake(info.offset_ns, 1000000000));
        if (self.pcmEpoch != info.epoch) {
            self.pcmEpoch = info.epoch;
            self.pcmOrigin = CMTimeSubtract(CMTimeMaximum(self.audioEnd, CMTimeSubtract(source, self.epoch)), CMTimeMake((int64_t)info.position, info.rate));
        }
        CMTime time = CMTimeAdd(self.pcmOrigin, CMTimeMake((int64_t)info.position, info.rate));
        if (![self appendNativeFrames:frames count:info.frames at:time]) { [self finish:@"L’encodage sans perte du son TV a échoué."]; return; }
        self.lastAudio = time;
    }
}

- (BOOL)appendNativeFrames:(const int32_t *)frames count:(size_t)count at:(CMTime)time {
    if (self.flac) {
        // Keep one integer frame clock. Pad actual source gaps with silence, never drop programme words.
        int64_t gap = CMTimeConvertScale(CMTimeSubtract(time, CMTimeMake((int64_t)self.flac.submitted, self.pcmFormat.rate)), self.pcmFormat.rate, kCMTimeRoundingMethod_RoundHalfAwayFromZero).value;
        if (gap > (int64_t)self.pcmFormat.rate * 2) return NO;
        while (gap > 0) {
            size_t block = MIN((uint64_t)gap, 8192u);
            if (![self.flac push:NULL count:block] || ![self.flac drain:self.audio]) return NO;
            gap -= block;
        }
        if (![self.flac push:frames count:count] || ![self.flac drain:self.audio]) return NO;
        self.audioEnd = CMTimeMake((int64_t)self.flac.submitted, self.pcmFormat.rate); return YES;
    }
    CMSampleBufferRef pcm = presentation_native_pcm(time, self.pcmFormat.rate, self.pcmFormat.channels, self.pcmFormat.mask, count, frames);
    if (!pcm) return NO;
    BOOL accepted = [self.audio appendSampleBuffer:pcm]; CFRelease(pcm);
    if (accepted) self.audioEnd = CMTimeAdd(time, CMTimeMake((int64_t)count, self.pcmFormat.rate)); return accepted;
}

- (void)silenceUntil:(CMTime)time {
    // The caller reserves 500 ms for asynchronous captured PCM before filling idle gaps.
    // At most three 33 ms blocks per tick; static/paused views remain a valid live A/V stream.
    for (int index = 0; index < 3 && !self.retired && self.audio.readyForMoreMediaData && CMTimeCompare(self.audioEnd, time) <= 0; index++) {
        uint32_t rate = self.pcmRead ? self.pcmFormat.rate : 48000;
        size_t frames = MIN(8192u, rate / 30);
        if (self.flac) {
            if (![self appendNativeFrames:NULL count:frames at:self.audioEnd]) [self finish:@"Préparation du silence FLAC impossible."];
            continue;
        }
        CMSampleBufferRef silent = self.pcmRead ? presentation_native_pcm(self.audioEnd, rate, self.pcmFormat.channels, self.pcmFormat.mask, frames, NULL) : presentation_pcm(self.audioEnd, frames, NULL);
        if (!silent) { [self finish:@"Préparation du son de la présentation impossible."]; return; }
        BOOL accepted = [self.audio appendSampleBuffer:silent]; CFRelease(silent);
        if (!accepted) { [self finish:@"L’encodage du son de la présentation a échoué."]; return; }
        self.audioEnd = CMTimeAdd(self.audioEnd, CMTimeMake((int64_t)frames, rate));
    }
}

- (void)stream:(SCStream *)stream didStopWithError:(NSError *)error {
    (void)stream; (void)error;
    if (!self.retired) [self finish:@"Le Mac a interrompu le partage de la fenêtre Phémios."];
}
- (void)assetWriter:(AVAssetWriter *)writer didOutputSegmentData:(NSData *)data segmentType:(AVAssetSegmentType)type segmentReport:(AVAssetSegmentReport *)report {
    if (self.retired || (writer != self.writer && writer != self.audioWriter)) return;
    if (data.length > 8 * 1024 * 1024) { [self finish:@"Le flux de présentation dépasse la taille autorisée."]; return; }
    BOOL separateAudio = writer == self.audioWriter;
    if (separateAudio && type == AVAssetSegmentTypeInitialization) {
        data = presentation_flac_initialization(data, self.pcmFormat.bits);
        if (!data) { [self finish:@"Impossible de décrire le format FLAC produit par le Mac pour Chromecast."]; return; }
    }
    PhemiosHlsTrack *track = separateAudio ? self.audioTrack : self.videoTrack;
    NSString *initialization = separateAudio ? @"audio-init.mp4" : (self.formatGeneration ? [NSString stringWithFormat:@"init-%lu.mp4", (unsigned long)self.formatGeneration] : @"init.mp4");
    NSString *playlistName = separateAudio ? @"audio.m3u8" : (self.airplay ? @"index.m3u8" : @"stream.m3u8");
    BOOL ready = NO;
    @synchronized(self) {
        if (type == AVAssetSegmentTypeInitialization) {
            self.resources[initialization] = data;
            if (!self.airplay && !separateAudio) {
                NSString *codec = presentation_avc_codec(data);
                if (!codec) { [self finish:@"Impossible de décrire le format vidéo produit par le Mac pour Chromecast."]; return; }
                uint64_t bandwidth = self.flac ? 10000000ull + (uint64_t)self.pcmFormat.rate * self.pcmFormat.channels * self.pcmFormat.bits * 11 / 10 : 10000000ull;
                NSString *audio = self.flac ? [NSString stringWithFormat:@"#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"source\",NAME=\"Audio\",DEFAULT=YES,AUTOSELECT=YES,CHANNELS=\"%u\",URI=\"audio.m3u8\"\n",self.pcmFormat.channels] : @"";
                NSString *master = [NSString stringWithFormat:@"#EXTM3U\n#EXT-X-VERSION:7\n%@#EXT-X-STREAM-INF:BANDWIDTH=%llu,RESOLUTION=%zux%zu,FRAME-RATE=30.000,CODECS=\"%@\"%@\nstream.m3u8\n", audio, (unsigned long long)bandwidth, presentation_width, presentation_height, [codec stringByAppendingString:self.flac ? @",fLaC" : @",mp4a.40.2"], self.flac ? @",AUDIO=\"source\"" : @""];
                self.resources[@"index.m3u8"] = [master dataUsingEncoding:NSUTF8StringEncoding];
            }
        } else {
            NSString *name = [NSString stringWithFormat:@"%@segment-%lu.m4s", separateAudio ? @"audio-" : @"", (unsigned long)track.sequence++];
            double duration = 0;
            for (AVAssetSegmentTrackReport *row in report.trackReports) duration = fmax(duration, CMTimeGetSeconds(row.duration));
            if (!isfinite(duration) || duration <= 0 || round(duration) > 1) {
                NSString *error = @"Le flux TV a été interrompu trop longtemps.";
                if (self.airplay && self.pcmRead) {
                    error = isfinite(duration) && duration > 0
                        ? [NSString stringWithFormat:@"L’encodeur AirPlay a produit un fragment de %.3f s après %lu fragments publiés.", duration, (unsigned long)(track.sequence - 1)]
                        : [NSString stringWithFormat:@"L’encodeur AirPlay n’a pas fourni de durée pour le fragment %lu.", (unsigned long)track.sequence];
                }
                [self finish:error]; return;
            }
            track.mediaTime += duration; self.resources[name] = data;
            NSMutableDictionary *segment = [@{@"name":name,@"duration":@(duration),@"sequence":@(track.sequence - 1),@"initialization":initialization,@"generation":@(self.formatGeneration)} mutableCopy];
            if (self.flac) {
                // Each Cast writer has one track. Its timestamp identifies the first sample in this fragment.
                AVAssetSegmentTrackReport *row = report.trackReports.firstObject;
                double seconds = row ? CMTimeGetSeconds(row.earliestPresentationTimeStamp) : NAN;
                if (!isfinite(seconds)) { [self finish:@"Le fragment Chromecast ne contient pas de repère temporel."]; return; }
                NSDate *date = [self.castProgramStart dateByAddingTimeInterval:seconds];
                segment[@"programDateTime"] = [self.castProgramFormatter stringFromDate:date];
            }
            [track.segments addObject:segment];
            NSDictionary *removed = nil;
            if (track.segments.count > 8) { removed = track.segments.firstObject; [track.segments removeObjectAtIndex:0]; }
            double window = 0; for (NSDictionary *row in track.segments) window += [row[@"duration"] doubleValue];
            track.longest = fmax(track.longest, window);
            if (removed) [track.retained addObject:@{@"name":removed[@"name"],@"expires":@(track.mediaTime + [removed[@"duration"] doubleValue] + track.longest),@"initialization":removed[@"initialization"]}];
            while (track.retained.count && [track.retained.firstObject[@"expires"] doubleValue] <= track.mediaTime) {
                [self.resources removeObjectForKey:track.retained.firstObject[@"name"]]; [track.retained removeObjectAtIndex:0];
            }
            if (self.airplay && self.pcmRead) {
                NSMutableSet *needed = [NSMutableSet setWithObject:initialization];
                for (NSDictionary *row in track.segments) [needed addObject:row[@"initialization"]];
                for (NSDictionary *row in track.retained) [needed addObject:row[@"initialization"]];
                for (NSString *key in self.resources.allKeys) {
                    if (([key isEqualToString:@"init.mp4"] || ([key hasPrefix:@"init-"] && [key hasSuffix:@".mp4"])) && ![needed containsObject:key]) [self.resources removeObjectForKey:key];
                }
            }
            NSUInteger bytes = 0; for (NSData *resource in self.resources.allValues) bytes += resource.length;
            if (self.resources.count > ((self.flac || (self.airplay && self.pcmRead)) ? 68u : 34u) || bytes > (self.pcmRead ? 256u : 64u) * 1024 * 1024) { [self finish:@"Le flux de présentation dépasse la mémoire autorisée."]; return; }
            NSMutableString *playlist = [NSMutableString stringWithFormat:@"#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:%@\n#EXT-X-DISCONTINUITY-SEQUENCE:%@\n#EXT-X-INDEPENDENT-SEGMENTS\n",track.segments.firstObject[@"sequence"],track.segments.firstObject[@"generation"]];
            NSString *previousMap = nil;
            for (NSDictionary *row in track.segments) {
                NSString *map = row[@"initialization"];
                if (![previousMap isEqualToString:map]) {
                    if (previousMap) [playlist appendString:@"#EXT-X-DISCONTINUITY\n"];
                    [playlist appendFormat:@"#EXT-X-MAP:URI=\"%@\"\n",map]; previousMap = map;
                }
                NSString *date = row[@"programDateTime"];
                if (date) [playlist appendFormat:@"#EXT-X-PROGRAM-DATE-TIME:%@\n", date];
                [playlist appendFormat:@"#EXTINF:%.6f,\n%@\n",[row[@"duration"] doubleValue],row[@"name"]];
            }
            self.resources[playlistName] = [playlist dataUsingEncoding:NSUTF8StringEncoding];
            // A live AirPlay receiver can need a full HLS window before choosing its first segment.
            BOOL available = self.videoTrack.mediaTime >= 3;
            if (self.airplay) available = self.pcmRead ? available && self.videoTrack.segments.count >= 6 : self.videoTrack.segments.count > 0;
            NSString *startupInitialization = self.airplay ? initialization : @"init.mp4";
            ready = available && self.resources[startupInitialization] && self.resources[@"index.m3u8"]
                && (!self.flac || (self.audioTrack.mediaTime >= 3 && self.resources[@"audio-init.mp4"] && self.resources[@"audio.m3u8"]));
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
        if (self.pcmRelease) { self.pcmRelease(self.pcmContext); self.pcmContext = NULL; self.pcmRead = NULL; self.pcmRelease = NULL; }
        [self.stream stopCaptureWithCompletionHandler:^(NSError *error) { (void)error; }]; self.stream = nil; self.imageContext = nil;
        [self.writer cancelWriting]; self.writer = nil; [self.audioWriter cancelWriting]; self.audioWriter = nil; self.flac = nil;
        if (self.frame) { CVPixelBufferRelease(self.frame); self.frame = NULL; }
        self.frameInfo = nil;
        @synchronized(self) { [self.resources removeAllObjects]; [self.videoTrack.segments removeAllObjects]; [self.videoTrack.retained removeAllObjects]; [self.audioTrack.segments removeAllObjects]; [self.audioTrack.retained removeAllObjects]; }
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
static bool presentation_start(uint64_t identifier, void *window, void *sourceWindow, const char *url, bool airplay, bool audioOnly, bool playbackOnly, bool airplayAac, void *context, PresentationReply reply, void *pcmContext, PhemiosPcmRead pcmRead, PhemiosPcmRelease pcmRelease) {
    if (!NSThread.isMainThread || !window || !sourceWindow || !url || held_presentation()) return false;
    PhemiosPresentation *session = [PhemiosPresentation new]; session.identifier = identifier;
    session.pcmContext = pcmContext; session.pcmRead = pcmRead; session.pcmRelease = pcmRelease;
    session.window = (__bridge NSWindow *)window;
    session.captureWindow = (__bridge NSWindow *)sourceWindow;
    if (@available(macOS 14, *)) {
        session.mainPreferences = presentation_webview(session.window.contentView).configuration.preferences;
        session.previousSchedulingPolicy = session.mainPreferences.inactiveSchedulingPolicy;
        session.mainPreferences.inactiveSchedulingPolicy = WKInactiveSchedulingPolicyNone;
    }
    session.url = [NSURL URLWithString:[NSString stringWithUTF8String:url]]; session.airplay = airplay;
    session.audioOnly = audioOnly; session.playbackOnly = playbackOnly; session.airplayAac = airplayAac;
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

bool phemios_presentation_start(uint64_t identifier, void *window, void *sourceWindow, const char *url, bool airplay, bool audioOnly, bool playbackOnly, void *context, PresentationReply reply) {
    return presentation_start(identifier, window, sourceWindow, url, airplay, audioOnly, playbackOnly, false, context, reply, NULL, NULL, NULL);
}
bool phemios_presentation_start_pcm(uint64_t identifier, void *window, void *sourceWindow, const char *url, bool audioOnly, bool playbackOnly, bool airplayAac, void *context, PresentationReply reply, void *pcmContext, PhemiosPcmRead read, PhemiosPcmRelease release) {
    if (!read || !release || !pcmContext) return false;
    return presentation_start(identifier, window, sourceWindow, url, true, audioOnly, playbackOnly, airplayAac, context, reply, pcmContext, read, release);
}

bool phemios_presentation_start_cast_pcm(uint64_t identifier, void *window, void *sourceWindow, const char *url, bool audioOnly, bool playbackOnly, void *context, PresentationReply reply, void *pcmContext, PhemiosPcmRead read, PhemiosPcmRelease release) {
    if (!read || !release || !pcmContext) return false;
    return presentation_start(identifier, window, sourceWindow, url, false, audioOnly, playbackOnly, false, context, reply, pcmContext, read, release);
}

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
        NSString *codec = session.airplayAac ? @"AAC" : session.airplay ? @"ALAC" : @"FLAC";
        NSDictionary *audio = session.pcmFormat.rate ? @{@"codec":codec, @"sample_rate":@(session.pcmFormat.rate), @"bits":@(session.pcmFormat.bits), @"channels":@(session.pcmFormat.channels), @"mask":@(session.pcmFormat.mask)} : @{};
        state = @{@"audio":audio, @"stopped": @(session.retired), @"cancelled": @(session.cancelled), @"error": session.failure ?: session.player.currentItem.error.localizedDescription ?: session.player.error.localizedDescription ?: @"", @"external": @([session airplayActive] && session.airplayStarted)};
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
