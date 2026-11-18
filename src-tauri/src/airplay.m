#import <AppKit/AppKit.h>
#import <CoreAudio/CoreAudio.h>

// CPAL's CoreAudio device identity is the HAL UID. Display names are user editable.
bool phemios_is_airplay_output(const char *uid) {
    @autoreleasepool {
        NSString *string = [NSString stringWithUTF8String:uid];
        if (!string) return false;
        CFStringRef key = (__bridge CFStringRef)string;
        AudioObjectPropertyAddress address = { kAudioHardwarePropertyTranslateUIDToDevice,
            kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain };
        AudioDeviceID device = kAudioObjectUnknown;
        UInt32 size = sizeof(device);
        if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &address, sizeof(key), &key,
                &size, &device) != noErr || device == kAudioObjectUnknown) return false;
        address.mSelector = kAudioDevicePropertyTransportType;
        UInt32 transport = 0;
        size = sizeof(transport);
        return AudioObjectGetPropertyData(device, &address, 0, NULL, &size, &transport) == noErr
            && transport == kAudioDeviceTransportTypeAirPlay;
    }
}

// The OS owns receiver discovery, PIN entry and the selected system route.
bool phemios_open_airplay_settings(bool display) {
    @autoreleasepool {
        NSURL *url;
        if (@available(macOS 13, *)) {
            url = [NSURL URLWithString:display
                ? @"x-apple.systempreferences:com.apple.Displays-Settings.extension"
                : @"x-apple.systempreferences:com.apple.Sound-Settings.extension"];
        } else {
            url = [NSURL fileURLWithPath:display ? @"/System/Library/PreferencePanes/Displays.prefPane"
                : @"/System/Library/PreferencePanes/Sound.prefPane"];
        }
        return [[NSWorkspace sharedWorkspace] openURL:url];
    }
}
