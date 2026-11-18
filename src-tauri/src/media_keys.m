#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <IOKit/hidsystem/ev_keymap.h>
#import <IOKit/hidsystem/IOLLEvent.h>
#import <MediaPlayer/MediaPlayer.h>
#include <stdbool.h>
#include <stdint.h>

typedef bool (*MediaHandler)(uint8_t action);

// Main-run-loop state. Active event taps can consume an event only with macOS
// Accessibility permission. The OS grant is opt-in, with no startup prompt.
static MediaHandler handle_media;
static CFMachPortRef cold_play_tap;
static CFRunLoopSourceRef cold_play_source;
static bool cold_play_ready;
static bool has_played;
static bool play_pressed;

static bool consume_cold_play(uint32_t data, bool ready, bool *pressed, MediaHandler handler) {
    if ((data >> 16) != NX_KEYTYPE_PLAY) return false;
    switch ((data >> 8) & 0xff) {
    case NX_KEYDOWN:
        if (*pressed) return true;
        // Bit zero marks an autorepeat originating from an earlier press.
        *pressed = ready && !(data & 1);
        return *pressed;
    case NX_KEYUP:
        if (!*pressed) return false;
        *pressed = false;
        if (ready) handler(1); // Explicit Play is idempotent.
        return true;
    default:
        return false;
    }
}

static CGEventRef cold_play_event(CGEventTapProxy proxy, CGEventType type,
                                  CGEventRef event, void *context) {
    (void)proxy;
    (void)context;
    if (type == kCGEventTapDisabledByTimeout && cold_play_tap) {
        play_pressed = false;
        CGEventTapEnable(cold_play_tap, true);
    }
    if (type != NX_SYSDEFINED) return event;
    NSEvent *input = [NSEvent eventWithCGEvent:event];
    if (!input || input.type != NSEventTypeSystemDefined ||
        input.subtype != NX_SUBTYPE_AUX_CONTROL_BUTTONS) return event;
    bool ready = cold_play_ready && !has_played && NSApp.isActive && NSApp.keyWindow != nil;
    return consume_cold_play((uint32_t)input.data1, ready, &play_pressed, handle_media)
        ? NULL : event;
}

static void update_cold_play_tap(void) {
    if (cold_play_ready && !has_played && NSApp.isActive && AXIsProcessTrusted()) {
        if (cold_play_tap) return;
        cold_play_tap = CGEventTapCreate(kCGSessionEventTap, kCGHeadInsertEventTap,
            kCGEventTapOptionDefault, CGEventMaskBit(NX_SYSDEFINED), cold_play_event, NULL);
        if (!cold_play_tap) return;
        cold_play_source = CFMachPortCreateRunLoopSource(NULL, cold_play_tap, 0);
        if (cold_play_source) {
            CFRunLoopAddSource(CFRunLoopGetMain(), cold_play_source, kCFRunLoopCommonModes);
            return;
        }
    }
    if (cold_play_source) {
        CFRunLoopRemoveSource(CFRunLoopGetMain(), cold_play_source, kCFRunLoopCommonModes);
        CFRelease(cold_play_source);
        cold_play_source = NULL;
    }
    if (cold_play_tap) {
        CFMachPortInvalidate(cold_play_tap);
        CFRelease(cold_play_tap);
        cold_play_tap = NULL;
    }
    play_pressed = false;
}

void phemios_media_keys_install(MediaHandler handler) {
    handle_media = handler;
    for (NSNotificationName name in @[NSApplicationDidBecomeActiveNotification,
                                      NSApplicationDidResignActiveNotification]) {
        [NSNotificationCenter.defaultCenter addObserverForName:name object:NSApp queue:nil
            usingBlock:^(NSNotification *notification) {
                (void)notification;
                update_cold_play_tap();
            }];
    }
    MPRemoteCommandCenter *center = MPRemoteCommandCenter.sharedCommandCenter;
    NSArray<MPRemoteCommand *> *commands = @[center.togglePlayPauseCommand,
        center.playCommand, center.pauseCommand, center.nextTrackCommand,
        center.previousTrackCommand, center.stopCommand];
    [commands enumerateObjectsUsingBlock:^(MPRemoteCommand *command, NSUInteger index, BOOL *stop) {
        (void)stop;
        command.enabled = NO;
        [command addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *event) {
            (void)event;
            return handler((uint8_t)index) ? MPRemoteCommandHandlerStatusSuccess
                                          : MPRemoteCommandHandlerStatusCommandFailed;
        }];
    }];
}

void phemios_media_keys_update(const char *title, bool playing, bool can_resume) {
    cold_play_ready = can_resume;
    has_played = has_played || playing;
    update_cold_play_tap();
    MPNowPlayingInfoCenter *info = MPNowPlayingInfoCenter.defaultCenter;
    MPRemoteCommandCenter *commands = MPRemoteCommandCenter.sharedCommandCenter;
    NSString *name = title ? [NSString stringWithUTF8String:title] : nil;
    commands.togglePlayPauseCommand.enabled = name != nil;
    commands.playCommand.enabled = name != nil;
    commands.pauseCommand.enabled = name != nil;
    commands.nextTrackCommand.enabled = name != nil;
    commands.previousTrackCommand.enabled = name != nil;
    commands.stopCommand.enabled = name != nil;
    info.nowPlayingInfo = name ? @{MPMediaItemPropertyTitle: name,
        MPNowPlayingInfoPropertyPlaybackRate: playing ? @1 : @0} : nil;
    info.playbackState = !name ? MPNowPlayingPlaybackStateStopped
        : playing ? MPNowPlayingPlaybackStatePlaying : MPNowPlayingPlaybackStatePaused;
}
