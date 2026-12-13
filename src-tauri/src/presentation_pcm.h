// Typed, bounded pull from the account-owned post-DSP PCM destination.
typedef struct {
    uint32_t rate, channels, mask, frames;
    uint64_t epoch, position;
    int64_t offset_ns;
    uint32_t bits;
} PhemiosPcmInfo;
typedef bool (*PhemiosPcmRead)(void *, int32_t *, size_t, PhemiosPcmInfo *, char *, size_t);
typedef void (*PhemiosPcmRelease)(void *);
static AudioChannelLayoutTag presentation_alac_layout(uint32_t mask) {
    switch (mask) {
        case 1: return kAudioChannelLayoutTag_Mono;
        case 3: return kAudioChannelLayoutTag_Stereo;
        case 7: return kAudioChannelLayoutTag_MPEG_3_0_B;
        case 0x107: return kAudioChannelLayoutTag_MPEG_4_0_B;
        case 0x37: return kAudioChannelLayoutTag_MPEG_5_0_D;
        case 0x3f: return kAudioChannelLayoutTag_MPEG_5_1_D;
        // The native ALAC encoder's eight-channel layout is FRONT WIDE, not rear+side 7.1.
        // Never relabel those speakers merely because both layouts have eight channels.
        default: return 0;
    }
}
static bool presentation_native_format(PhemiosPcmInfo info) {
    return info.bits == 32 && info.rate >= 8000 && info.rate <= 192000 && info.channels >= 1 && info.channels <= 8
        && (uint32_t)__builtin_popcount(info.mask) == info.channels && presentation_alac_layout(info.mask) != 0;
}
static bool presentation_airplay_aac_format(PhemiosPcmInfo info) {
    return presentation_native_format(info) && (info.rate == 44100 || info.rate == 48000)
        && (info.mask == 1 || info.mask == 3);
}
// FLAC's surround pair is exposed as SIDE by common MP4 receivers/decoders.
// Refuse explicitly rear-labelled 5.0/5.1 instead of silently changing their positions.
// Quad and 7.1 retain their separate rear pair. Count alone is never a layout.
static bool presentation_flac_format(PhemiosPcmInfo info) {
    uint32_t mask = info.mask;
    bool layout = mask == 1 || mask == 3 || mask == 7 || mask == 0x33 || mask == 0x607 || mask == 0x60f || mask == 0x63f;
    return info.rate >= 8000 && info.rate <= 384000 && info.channels >= 1 && info.channels <= 8
        && __builtin_popcount(mask) == (int)info.channels && layout && (info.bits == 24 || info.bits == 32);
}
static CMSampleBufferRef presentation_native_pcm(CMTime time, uint32_t rate, uint32_t channels, uint32_t mask, size_t frames, const int32_t *source) {
    if (!frames || frames > 8192 || channels < 1 || channels > 8 || !presentation_alac_layout(mask)) return NULL;
    AudioStreamBasicDescription format = {rate, kAudioFormatLinearPCM, kAudioFormatFlagIsSignedInteger | kAudioFormatFlagIsPacked, channels * 4, 1, channels * 4, channels, 32, 0};
    AudioChannelLayout layout = {0}; layout.mChannelLayoutTag = channels == 1 ? kAudioChannelLayoutTag_Mono : kAudioChannelLayoutTag_UseChannelBitmap; layout.mChannelBitmap = channels == 1 ? 0 : mask;
    CMAudioFormatDescriptionRef description = NULL; CMBlockBufferRef block = NULL; CMSampleBufferRef buffer = NULL;
    size_t bytes = frames * channels * sizeof(int32_t);
    OSStatus status = CMAudioFormatDescriptionCreate(NULL, &format, sizeof(layout), &layout, 0, NULL, NULL, &description);
    if (status == noErr) status = CMBlockBufferCreateWithMemoryBlock(NULL, NULL, bytes, NULL, NULL, 0, bytes, 0, &block);
    if (status == noErr) {
        int32_t *packed = calloc(frames * channels, sizeof(int32_t));
        if (!packed) status = memFullErr;
        else { if (source) for (size_t f = 0; f < frames; f++) memcpy(packed + f * channels, source + f * 8, channels * sizeof(int32_t));
            status = CMBlockBufferReplaceDataBytes(packed, block, 0, bytes); free(packed); }
    }
    if (status == noErr) status = CMAudioSampleBufferCreateReadyWithPacketDescriptions(NULL, block, description, frames, time, NULL, &buffer);
    if (block) CFRelease(block); if (description) CFRelease(description);
    return status == noErr ? buffer : NULL;
}
