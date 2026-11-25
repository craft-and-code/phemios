// App-only Core Audio tap. The device callback only copies into a bounded SPSC reserve;
// resampling, encoding and diagnostics stay on the presentation queue.
#import <CoreAudio/CoreAudio.h>
#import <CoreAudio/CATapDescription.h>
#import <CoreAudio/AudioHardwareTapping.h>
#include <stdatomic.h>
#include <limits.h>
#include "presentation_processes.h"
#define PRESENTATION_AUDIO_SLOTS 64
#define PRESENTATION_AUDIO_FRAMES 8192
struct PresentationAudioBlock { uint64_t host; UInt32 frames; float samples[PRESENTATION_AUDIO_FRAMES * 2]; };
struct PresentationAudioRing {
    _Atomic unsigned write, read;
    _Atomic bool invalid;
    struct PresentationAudioBlock blocks[PRESENTATION_AUDIO_SLOTS];
};
static OSStatus presentation_audio_copy(AudioObjectID device, const AudioTimeStamp *now, const AudioBufferList *input, const AudioTimeStamp *time, AudioBufferList *output, const AudioTimeStamp *outTime, void *context) {
    (void)device; (void)now; (void)output; (void)outTime;
    struct PresentationAudioRing *ring = context;
    if (!input || !input->mNumberBuffers) return noErr;
    bool planar = input->mNumberBuffers == 2 && input->mBuffers[0].mNumberChannels == 1 && input->mBuffers[1].mNumberChannels == 1;
    bool packed = input->mNumberBuffers == 1 && input->mBuffers[0].mNumberChannels == 2;
    UInt32 frames = input->mBuffers[0].mDataByteSize / (sizeof(float) * (planar ? 1 : 2));
    if (!frames) return noErr;
    if ((!planar && !packed) || frames > PRESENTATION_AUDIO_FRAMES || !(time->mFlags & kAudioTimeStampHostTimeValid)) { atomic_store(&ring->invalid, true); return noErr; }
    unsigned write = atomic_load_explicit(&ring->write, memory_order_relaxed), read = atomic_load_explicit(&ring->read, memory_order_acquire);
    if (write - read >= PRESENTATION_AUDIO_SLOTS) { atomic_store(&ring->invalid, true); return noErr; }
    struct PresentationAudioBlock *block = &ring->blocks[write % PRESENTATION_AUDIO_SLOTS];
    for (UInt32 channel = 0; channel < (planar ? 2u : 1u); channel++) if (!input->mBuffers[channel].mData || input->mBuffers[channel].mDataByteSize < frames * sizeof(float) * (planar ? 1 : 2)) { atomic_store(&ring->invalid, true); return noErr; }
    for (UInt32 frame = 0; frame < frames; frame++) for (UInt32 channel = 0; channel < 2; channel++) {
        const float *source = input->mBuffers[planar ? channel : 0].mData;
        block->samples[frame * 2 + channel] = source[planar ? frame : frame * 2 + channel];
    }
    block->frames = frames; block->host = time->mHostTime;
    atomic_store_explicit(&ring->write, write + 1, memory_order_release); return noErr;
}
@interface PhemiosPresentationAudio : NSObject {
    struct PresentationAudioRing *_ring;
    AudioObjectID _tap, _device;
    AudioDeviceIOProcID _io;
}
@property CATapDescription *tapDescription;
@property double peak;
@property NSData *observedProcesses;
@property double nextProcessCheck;
@property AVAudioConverter *converter;
@property AVAudioPCMBuffer *input;
@property AVAudioPCMBuffer *output;
- (NSString *)start;
- (BOOL)prepareRate:(double)rate;
- (NSString *)drain:(void (^)(CMSampleBufferRef))receive;
- (NSString *)mute;
- (void)stop;
@end
@implementation PhemiosPresentationAudio
- (NSString *)start {
    if (@available(macOS 14.2, *)) {
        _ring = calloc(1, sizeof(*_ring)); if (!_ring) return @"Réserve audio TV indisponible.";
        self.tapDescription = [[CATapDescription alloc] initStereoMixdownOfProcesses:@[]];
        self.tapDescription.name = @"Phémios · son TV"; self.tapDescription.privateTap = YES;
        NSString *processError = [self refreshProcesses]; if (processError) return processError;
        OSStatus status;
        AudioObjectPropertyAddress address = {kAudioTapPropertyFormat, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
        UInt32 size;
        self.tapDescription.muteBehavior = CATapUnmuted;
        status = AudioHardwareCreateProcessTap(self.tapDescription, &_tap);
        if (status == noErr) {
            AudioStreamBasicDescription format = {0}; size = sizeof(format); address.mSelector = kAudioTapPropertyFormat;
            status = AudioObjectGetPropertyData(_tap, &address, 0, NULL, &size, &format);
            if (status == noErr && (format.mFormatID != kAudioFormatLinearPCM || !(format.mFormatFlags & kAudioFormatFlagIsFloat) || format.mBitsPerChannel != 32 || format.mChannelsPerFrame != 2 || format.mSampleRate < 8000 || format.mSampleRate > 192000)) return @"Format du son TV non pris en charge.";
            if (status == noErr) {
                if (![self prepareRate:format.mSampleRate]) return @"Conversion du son TV indisponible.";
            }
        }
        NSDictionary *device = @{@kAudioAggregateDeviceNameKey: @"Phémios TV", @kAudioAggregateDeviceUIDKey: NSUUID.UUID.UUIDString,
            @kAudioAggregateDeviceIsPrivateKey: @YES, @kAudioAggregateDeviceTapAutoStartKey: @YES,
            @kAudioAggregateDeviceTapListKey: @[@{@kAudioSubTapUIDKey: self.tapDescription.UUID.UUIDString, @kAudioSubTapDriftCompensationKey: @YES}]};
        if (status == noErr) status = AudioHardwareCreateAggregateDevice((__bridge CFDictionaryRef)device, &_device);
        if (status == noErr) status = AudioDeviceCreateIOProcID(_device, presentation_audio_copy, _ring, &_io);
        if (status == noErr) status = AudioDeviceStart(_device, _io);
        if (status != noErr) return [NSString stringWithFormat:@"Capture du son TV refusée ou indisponible (Core Audio %d).", (int)status];
        return nil;
    }
    return @"Le son réservé au téléviseur nécessite macOS 14.2 ou ultérieur.";
}
- (NSString *)refreshProcesses {
    AudioObjectPropertyAddress address = {kAudioHardwarePropertyProcessObjectList, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
    UInt32 bytes = 0;
    if (AudioObjectGetPropertyDataSize(kAudioObjectSystemObject, &address, 0, NULL, &bytes) != noErr || bytes > 65536) return @"Liste des processus audio Phémios indisponible.";
    NSMutableData *snapshot = [NSMutableData dataWithLength:bytes];
    if (bytes && AudioObjectGetPropertyData(kAudioObjectSystemObject, &address, 0, NULL, &bytes, snapshot.mutableBytes) != noErr) return @"Liste des processus audio Phémios indisponible.";
    snapshot.length = bytes;
    if (self.observedProcesses && [self.observedProcesses isEqualToData:snapshot]) return nil;
    NSSet<NSNumber *> *webkit = presentation_owned_webkit();
    if (!webkit) return @"Impossible d’identifier les processus WebKit appartenant à Phémios. Relancez le partage.";
    NSMutableArray<NSNumber *> *selected = [NSMutableArray array];
    const AudioObjectID *objects = snapshot.bytes;
    for (UInt32 index = 0; index < bytes / sizeof(*objects); index++) {
        AudioObjectPropertyAddress pidAddress = {kAudioProcessPropertyPID, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
        pid_t pid = 0; UInt32 length = sizeof(pid);
        if (AudioObjectGetPropertyData(objects[index], &pidAddress, 0, NULL, &length, &pid) == noErr && (pid == getpid() || [webkit containsObject:@(pid)])) [selected addObject:@(objects[index])];
    }
    self.tapDescription.processes = selected;
    if (_tap) {
        address.mSelector = kAudioTapPropertyDescription; CFTypeRef description = (__bridge CFTypeRef)self.tapDescription;
        if (AudioObjectSetPropertyData(_tap, &address, 0, NULL, sizeof(description), &description) != noErr) return @"Mise à jour des processus audio Phémios impossible.";
    }
    self.observedProcesses = snapshot; return nil;
}
- (BOOL)prepareRate:(double)rate {
    AVAudioFormat *input = [[AVAudioFormat alloc] initWithCommonFormat:AVAudioPCMFormatFloat32 sampleRate:rate channels:2 interleaved:YES];
    AVAudioFormat *output = [[AVAudioFormat alloc] initWithCommonFormat:AVAudioPCMFormatFloat32 sampleRate:48000 channels:2 interleaved:YES];
    self.converter = [[AVAudioConverter alloc] initFromFormat:input toFormat:output]; self.converter.primeMethod = AVAudioConverterPrimeMethod_None;
    self.input = [[AVAudioPCMBuffer alloc] initWithPCMFormat:input frameCapacity:PRESENTATION_AUDIO_FRAMES];
    self.output = [[AVAudioPCMBuffer alloc] initWithPCMFormat:output frameCapacity:49152];
    return self.converter && self.input && self.output;
}
- (NSString *)drain:(void (^)(CMSampleBufferRef))receive {
    if (!_ring) return nil;
    double now = NSProcessInfo.processInfo.systemUptime;
    if (_tap && now >= self.nextProcessCheck) { self.nextProcessCheck = now + 1; NSString *error = [self refreshProcesses]; if (error) return error; }
    if (atomic_load(&_ring->invalid)) return @"La capture audio TV a perdu des données. Relancez le partage.";
    unsigned read = atomic_load_explicit(&_ring->read, memory_order_relaxed), write = atomic_load_explicit(&_ring->write, memory_order_acquire);
    while (read != write) {
        struct PresentationAudioBlock *block = &_ring->blocks[read % PRESENTATION_AUDIO_SLOTS];
        self.input.frameLength = block->frames;
        double peak = 0; for (UInt32 index = 0; index < block->frames * 2; index++) peak = fmax(peak, fabs(block->samples[index])); self.peak = peak;
        memcpy(self.input.mutableAudioBufferList->mBuffers[0].mData, block->samples, block->frames * 2 * sizeof(float));
        __block BOOL supplied = NO; NSError *error = nil;
        AVAudioConverterOutputStatus status = [self.converter convertToBuffer:self.output error:&error withInputFromBlock:^AVAudioBuffer *(AVAudioPacketCount count, AVAudioConverterInputStatus *state) {
            (void)count; *state = supplied ? AVAudioConverterInputStatus_NoDataNow : AVAudioConverterInputStatus_HaveData; supplied = YES; return *state == AVAudioConverterInputStatus_HaveData ? self.input : nil;
        }];
        if (status == AVAudioConverterOutputStatus_Error || error) return @"La conversion du son TV a échoué.";
        for (UInt32 offset = 0; offset < self.output.frameLength; offset += PRESENTATION_AUDIO_FRAMES) {
            UInt32 frames = MIN(PRESENTATION_AUDIO_FRAMES, self.output.frameLength - offset);
            CMTime time = CMTimeAdd(CMClockMakeHostTimeFromSystemUnits(block->host), CMTimeMake(offset, 48000));
            CMSampleBufferRef pcm = presentation_pcm(time, frames, (const float *)self.output.audioBufferList->mBuffers[0].mData + offset * 2);
            if (!pcm) return @"Préparation du son TV impossible.";
            receive(pcm); CFRelease(pcm);
        }
        atomic_store_explicit(&_ring->read, ++read, memory_order_release);
    }
    return nil;
}
- (NSString *)mute {
    if (@available(macOS 14.2, *)) {
        if (self.tapDescription.muteBehavior == CATapMutedWhenTapped) return nil;
        self.tapDescription.muteBehavior = CATapMutedWhenTapped;
        AudioObjectPropertyAddress address = {kAudioTapPropertyDescription, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
        CFTypeRef description = (__bridge CFTypeRef)self.tapDescription;
        OSStatus status = AudioObjectSetPropertyData(_tap, &address, 0, NULL, sizeof(description), &description);
        if (status != noErr) return @"Impossible de réserver le son au téléviseur.";
    }
    return nil;
}
- (void)stop {
    if (@available(macOS 14.2, *)) {
        if (_device && _io) { AudioDeviceStop(_device, _io); AudioDeviceDestroyIOProcID(_device, _io); _io = NULL; }
        if (_device) { AudioHardwareDestroyAggregateDevice(_device); _device = 0; }
        if (_tap) { AudioHardwareDestroyProcessTap(_tap); _tap = 0; }
    }
    free(_ring); _ring = NULL;
}
- (void)dealloc { [self stop]; }
@end
