// Exercise AVFoundation's actual HTTP HLS reader without screen capture, a TV or audible output.
#import <AVFoundation/AVFoundation.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#import <Foundation/Foundation.h>
#include <math.h>
#include <stdio.h>

int main(int argc, const char **argv) {
    @autoreleasepool {
        NSURLComponents *address = (argc == 2 || argc == 3) ? [NSURLComponents componentsWithString:[NSString stringWithUTF8String:argv[1]]] : nil;
        if (![address.scheme isEqualToString:@"http"] || ![address.host isEqualToString:@"127.0.0.1"] || address.port.integerValue <= 0 || address.port.integerValue > 65535 || address.user || address.password || address.fragment) {
            fprintf(stderr, "Expected one loopback HTTP presentation URL.\n");
            return 2;
        }
        BOOL audioOnly = argc == 3 && strncmp(argv[2], "audio", 5) == 0;
        BOOL transition = argc == 3 && strstr(argv[2], "transition") != NULL;
        double requiredProgress = transition ? 3 : 1;
        AVPlayerItem *item = [AVPlayerItem playerItemWithURL:address.URL];
        AVPlayerItemVideoOutput *output = [[AVPlayerItemVideoOutput alloc] initWithPixelBufferAttributes:@{(NSString *)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)}];
        output.suppressesPlayerRendering = YES;
        if (!audioOnly) [item addOutput:output];
        AVPlayer *player = [AVPlayer playerWithPlayerItem:item];
        player.muted = YES;
        player.allowsExternalPlayback = YES;
        [player play];
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:20];
        double baseline = NAN, progress = 0;
        size_t width = 0, height = 0;
        BOOL ready = NO;
        while (deadline.timeIntervalSinceNow > 0 && player.status != AVPlayerStatusFailed && item.status != AVPlayerItemStatusFailed) {
            @autoreleasepool {
                [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
                if (item.status != AVPlayerItemStatusReadyToPlay) continue;
                ready = YES;
                CMTime time = player.currentTime;
                if (!CMTIME_IS_NUMERIC(time)) continue;
                double position = CMTimeGetSeconds(time);
                if (!isfinite(position)) continue;
                // Live streams can start at a nonzero timestamp before playback advances.
                if (!isfinite(baseline)) baseline = position;
                progress = fmax(progress, position - baseline);
                CVPixelBufferRef image = [output copyPixelBufferForItemTime:time itemTimeForDisplay:NULL];
                if (image) {
                    width = CVPixelBufferGetWidth(image); height = CVPixelBufferGetHeight(image);
                    CVPixelBufferRelease(image);
                }
                if (progress >= requiredProgress && (audioOnly || (width > 0 && height > 0))) break;
            }
        }
        BOOL passed = ready && item.status == AVPlayerItemStatusReadyToPlay && progress >= requiredProgress && (audioOnly || (width > 0 && height > 0));
        if (passed && audioOnly) printf("AVPlayer read audio-only HTTP HLS and advanced %.3f s (muted).\n", progress);
        else if (passed) printf("AVPlayer read HTTP HLS, advanced %.3f s and decoded a %zux%zu frame (muted).\n", progress, width, height);
        else fprintf(stderr, "AVPlayer HLS failed: player=%ld item=%ld control=%ld wait=%s time=%.6f progress=%.6f frame=%zux%zu playerError=%s itemError=%s\n", (long)player.status, (long)item.status, (long)player.timeControlStatus, player.reasonForWaitingToPlay.UTF8String ?: "", CMTimeGetSeconds(player.currentTime), progress, width, height, player.error.description.UTF8String ?: "", item.error.description.UTF8String ?: "");
        [player pause];
        [player replaceCurrentItemWithPlayerItem:nil];
        return passed ? 0 : 1;
    }
}
