#import <assert.h>
#import <IOKit/hidsystem/ev_keymap.h>
#import <IOKit/hidsystem/IOLLEvent.h>
#import "media_keys.m"

static int plays;
static bool handle(uint8_t action) {
    assert(action == 1);
    plays++;
    return true;
}

int main(void) {
    bool pressed = false;
    const uint32_t playDown = (NX_KEYTYPE_PLAY << 16) | (NX_KEYDOWN << 8);
    const uint32_t playUp = (NX_KEYTYPE_PLAY << 16) | (NX_KEYUP << 8);
    const uint32_t volumeDown = (NX_KEYTYPE_SOUND_DOWN << 16) | (NX_KEYDOWN << 8);
    assert(!consume_cold_play(playDown, false, &pressed, handle));
    assert(!consume_cold_play(playUp, true, &pressed, handle));
    assert(!consume_cold_play(volumeDown, true, &pressed, handle));
    assert(!consume_cold_play(playDown | 1, true, &pressed, handle));
    assert(consume_cold_play(playDown, true, &pressed, handle));
    assert(consume_cold_play(playDown | 1, true, &pressed, handle));
    assert(plays == 0);
    assert(consume_cold_play(playUp, true, &pressed, handle));
    assert(!consume_cold_play(playUp, true, &pressed, handle));
    assert(plays == 1);
    assert(consume_cold_play(playDown, true, &pressed, handle));
    assert(consume_cold_play(playUp, false, &pressed, handle));
    assert(plays == 1);
}
