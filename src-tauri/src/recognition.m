#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>
#import <ShazamKit/ShazamKit.h>
#include <stdint.h>

typedef void (*RecognitionReply)(void *, const char *);

// The main queue owns the capture, including permission, timers and teardown.
API_AVAILABLE(macos(12.0))
@interface PhRecognition : NSObject <SHSessionDelegate>
@property uint32_t requestId;
@property void *context;
@property RecognitionReply reply;
@property (strong) AVAudioEngine *engine;
@property (strong) AVAudioMixerNode *mixer;
@property BOOL tapped;
@property (strong) SHSession *session;
- (void)start;
- (void)finish:(NSDictionary *)reply;
@end

static PhRecognition *active API_AVAILABLE(macos(12.0));

@implementation PhRecognition
- (void)finish:(NSDictionary *)response {
    if (active != self) return;
    // Keep self alive until the callback takes ownership of its Rust context.
    self.session.delegate = nil;
    [self.engine stop];
    if (self.tapped) [self.mixer removeTapOnBus:0];
    self.reply(self.context, [[NSString alloc] initWithData:
        [NSJSONSerialization dataWithJSONObject:response options:0 error:nil]
        encoding:NSUTF8StringEncoding].UTF8String);
    active = nil;
}

- (void)start {
    AVAudioEngine *engine = [AVAudioEngine new];
    AVAudioInputNode *input = engine.inputNode;
    AVAudioFormat *inputFormat = [input outputFormatForBus:0];
    if (inputFormat.channelCount == 0 || inputFormat.sampleRate <= 0) {
        [self finish:@{@"status": @"microphone_unavailable"}];
        return;
    }

    // Use a silent mixer to supply ShazamKit with a supported mono PCM format.
    AVAudioMixerNode *mixer = [AVAudioMixerNode new];
    AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:48000 channels:1];
    [engine attachNode:mixer];
    SHSession *session = [SHSession new];
    session.delegate = self;
    self.session = session;
    self.engine = engine;
    self.mixer = mixer;

    // The older engine methods raise exceptions if, for example, the device disappears.
    AVAudioNodeTapBlock tap = ^(AVAudioPCMBuffer *buffer, AVAudioTime *time) {
        [session matchStreamingBuffer:buffer atTime:time];
    };
    NSError *error = nil;
    @try {
#if __MAC_OS_X_VERSION_MAX_ALLOWED >= 270000
        if (@available(macOS 27.0, *)) {
            if (![engine connect:input to:mixer format:inputFormat error:&error] ||
                ![engine connect:mixer to:engine.mainMixerNode format:format error:&error] ||
                ![mixer installTapOnBus:0 bufferSize:8192 format:nil error:&error block:tap]) {
                [self finish:@{@"status": @"microphone_unavailable"}];
                return;
            }
        } else
#endif
        {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
            [engine connect:input to:mixer format:inputFormat];
            [engine connect:mixer to:engine.mainMixerNode format:format];
            [mixer installTapOnBus:0 bufferSize:8192 format:nil block:tap];
#pragma clang diagnostic pop
        }
        self.tapped = YES;
        engine.mainMixerNode.outputVolume = 0;
    } @catch (NSException *exception) {
        [self finish:@{@"status": @"microphone_unavailable"}];
        return;
    }

    if (![engine startAndReturnError:&error]) {
        [self finish:@{@"status": @"microphone_unavailable"}];
        return;
    }
    __weak PhRecognition *request = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [request finish:@{@"status": @"no_match"}];
    });
}

- (void)session:(SHSession *)session didFindMatch:(SHMatch *)match {
    for (SHMatchedMediaItem *item in match.mediaItems) {
        if (item.title.length == 0) continue;
        NSDictionary *result = @{
            @"status": @"match",
            @"title": item.title,
            @"artist": item.artist ?: [NSNull null],
            @"isrc": item.isrc ?: [NSNull null],
            @"appleMusic": item.appleMusicURL.absoluteString ?: [NSNull null],
            @"artwork": item.artworkURL.absoluteString ?: [NSNull null]
        };
        dispatch_async(dispatch_get_main_queue(), ^{ [self finish:result]; });
        return;
    }
}

- (void)session:(SHSession *)session didNotFindMatchForSignature:(SHSignature *)signature
          error:(NSError *)error {
    // Silence and misses can occur before a later buffer contains enough music.
    if (!error || ([error.domain isEqualToString:SHErrorDomain] &&
        error.code == SHErrorCodeSignatureInvalid)) return;
    dispatch_async(dispatch_get_main_queue(), ^{ [self finish:@{@"status": @"service_error"}]; });
}
@end

// Use the host's symbol for its Shazam feature. No third-party logo is bundled.
const char *phemios_recognition_symbol(void) {
    static NSString *encoded;
    static dispatch_once_t once;
    if (@available(macOS 12.0, *)) {
        dispatch_once(&once, ^{
            NSImage *icon = [NSImage imageWithSystemSymbolName:@"shazam.logo" accessibilityDescription:nil];
            NSImage *large = [icon imageWithSymbolConfiguration:
                [NSImageSymbolConfiguration configurationWithPointSize:36 weight:NSFontWeightRegular]];
            NSData *tiff = (large ?: icon).TIFFRepresentation;
            if (!tiff) return;
            NSBitmapImageRep *bitmap = [NSBitmapImageRep imageRepWithData:tiff];
            NSData *png = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            encoded = [png base64EncodedStringWithOptions:0];
        });
    }
    return encoded.UTF8String;
}

bool phemios_recognition_available(void) {
    if (@available(macOS 12.0, *)) return true;
    return false;
}

bool phemios_recognition_start(uint32_t requestId, void *context, RecognitionReply reply) {
    if (@available(macOS 12.0, *)) {
        if (active) return false;
        PhRecognition *request = [PhRecognition new];
        request.requestId = requestId;
        request.context = context;
        request.reply = reply;
        active = request;
        __weak PhRecognition *pending = request;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            if (!pending.engine) [pending finish:@{@"status": @"microphone_unavailable"}];
        });
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
            dispatch_async(dispatch_get_main_queue(), ^{
                PhRecognition *current = pending;
                if (!current || active != current) return;
                if (granted) [current start];
                else [current finish:@{@"status": @"permission_denied"}];
            });
        }];
        return true;
    }
    return false;
}

void phemios_recognition_cancel(uint32_t requestId) {
    if (@available(macOS 12.0, *)) {
        if (active && active.requestId == requestId)
            [active finish:@{@"status": @"cancelled"}];
    }
}
