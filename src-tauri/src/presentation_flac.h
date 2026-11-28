// Narrow ABI of aede-audio's already-approved libFLAC; checked against its actual header in tests.
typedef int (*AedeFlacPacket)(void *, const uint8_t *, size_t, unsigned);
extern void *aede_flac_encoder_new(unsigned, unsigned, unsigned);
extern int aede_flac_encoder_streaminfo(void *, uint8_t *, size_t);
extern int aede_flac_encoder_push(void *, const int32_t *, size_t, AedeFlacPacket, void *);
extern int aede_flac_encoder_finish(void *, AedeFlacPacket, void *);
extern void aede_flac_encoder_free(void *);

@interface PhemiosFlacAudio : NSObject
@property void *encoder;
@property CMAudioFormatDescriptionRef format;
@property NSMutableArray<NSDictionary *> *packets;
@property uint32_t rate, channels, bits;
@property uint64_t submitted, emitted;
@property size_t queuedBytes;
- (instancetype)initWithFormat:(PhemiosPcmInfo)info;
- (BOOL)push:(const int32_t *)frames count:(size_t)count;
- (BOOL)finish;
- (BOOL)drain:(AVAssetWriterInput *)input;
@end
static int presentation_flac_packet(void *context, const uint8_t *bytes, size_t count, unsigned frames) {
    PhemiosFlacAudio *audio = (__bridge PhemiosFlacAudio *)context;
    if (audio.packets.count >= 256 || count > 256 * 1024 || audio.queuedBytes + count > 8 * 1024 * 1024) return 0;
    [audio.packets addObject:@{@"bytes":[NSData dataWithBytes:bytes length:count], @"frames":@(frames), @"position":@(audio.emitted)}];
    audio.emitted += frames; audio.queuedBytes += count; return 1;
}
@implementation PhemiosFlacAudio
- (instancetype)initWithFormat:(PhemiosPcmInfo)info {
    self = [super init]; if (!self || !presentation_flac_format(info)) return nil;
    _rate = info.rate; _channels = info.channels; _bits = info.bits; _packets = [NSMutableArray array];
    _encoder = aede_flac_encoder_new(info.rate, info.channels, info.bits); if (!_encoder) return nil;
    // CoreAudio's dfLa magic cookie is a FullBox followed by one STREAMINFO block.
    uint8_t cookie[50] = {0,0,0,50,'d','f','L','a',0,0,0,0,0x80,0,0,34};
    if (!aede_flac_encoder_streaminfo(_encoder, cookie + 16, 34)) return nil;
    AudioStreamBasicDescription format = {info.rate,kAudioFormatFLAC,0,0,0,0,info.channels,info.bits,0};
    AudioChannelLayout layout = {0}; layout.mChannelLayoutTag = info.channels == 1 ? kAudioChannelLayoutTag_Mono : kAudioChannelLayoutTag_UseChannelBitmap;
    layout.mChannelBitmap = info.channels == 1 ? 0 : info.mask;
    if (CMAudioFormatDescriptionCreate(NULL, &format, sizeof(layout), &layout, sizeof(cookie), cookie, NULL, &_format) != noErr) return nil;
    return self;
}
- (BOOL)push:(const int32_t *)frames count:(size_t)count {
    if (!count || count > 8192) return NO;
    int32_t *zero = frames ? NULL : calloc(count * 8, sizeof(int32_t)); if (!frames && !zero) return NO;
    BOOL ok = aede_flac_encoder_push(self.encoder, frames ?: zero, count, presentation_flac_packet, (__bridge void *)self);
    free(zero); if (ok) self.submitted += count; return ok;
}
- (BOOL)finish { return aede_flac_encoder_finish(self.encoder, presentation_flac_packet, (__bridge void *)self) != 0; }
- (BOOL)drain:(AVAssetWriterInput *)input {
    while (self.packets.count && input.readyForMoreMediaData) {
        NSDictionary *packet = self.packets.firstObject; NSData *bytes = packet[@"bytes"];
        CMBlockBufferRef block = NULL; CMSampleBufferRef sample = NULL;
        AudioStreamPacketDescription description = {0, [packet[@"frames"] unsignedIntValue], (UInt32)bytes.length};
        OSStatus status = CMBlockBufferCreateWithMemoryBlock(NULL, NULL, bytes.length, NULL, NULL, 0, bytes.length, 0, &block);
        if (status == noErr) status = CMBlockBufferReplaceDataBytes(bytes.bytes, block, 0, bytes.length);
        if (status == noErr) status = CMAudioSampleBufferCreateReadyWithPacketDescriptions(NULL, block, self.format, 1, CMTimeMake([packet[@"position"] longLongValue], self.rate), &description, &sample);
        BOOL ok = status == noErr && [input appendSampleBuffer:sample];
        if (sample) CFRelease(sample); if (block) CFRelease(block); if (!ok) return NO;
        self.queuedBytes -= bytes.length; [self.packets removeObjectAtIndex:0];
    }
    return YES;
}
- (void)dealloc { if (_encoder) aede_flac_encoder_free(_encoder); if (_format) CFRelease(_format); }
@end
