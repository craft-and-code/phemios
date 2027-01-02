// The on-picture DVD bar and window keys. This file only reports input: it never touches libVLC,
// audio, accounts or files. Everything here runs on the main thread.
#import <AppKit/AppKit.h>

typedef struct {
  bool paused, menu, french, ready;
  int64_t position, duration;
  int32_t chapter, chapters;
  double volume;
} PhemiosDvdView;

enum { Space, Left, Right, Up, Down, Enter, Previous, Next, SeekTo, Volume };
extern void phemios_dvd_input(int32_t event, double value);
extern bool phemios_dvd_bar_visible(bool menu, bool paused, bool in_use, double idle);

@interface PhemiosDvdPanel : NSPanel
@end
@implementation PhemiosDvdPanel
// Keys must stay with the video window, which owns full screen.
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

@interface PhemiosDvdSlider : NSSlider
@end
@implementation PhemiosDvdSlider
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
@end
@interface PhemiosDvdButton : NSButton
@end
@implementation PhemiosDvdButton
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
@end

@interface PhemiosDvdControls : NSObject {
  NSWindow *_window;
  PhemiosDvdPanel *_panel;
  NSVisualEffectView *_bar;
  NSButton *_play, *_previous, *_next, *_full;
  PhemiosDvdSlider *_seek, *_volume;
  NSTextField *_elapsed, *_total;
  NSTrackingArea *_tracking;
  NSTimer *_timer;
  id _keys;
  NSTimeInterval _moved;
  BOOL _seeking, _changingVolume, _shown;
  PhemiosDvdView _state;
}
@end

@implementation PhemiosDvdControls

static NSString *clockText(int64_t milliseconds) {
  int64_t seconds = MAX(0, milliseconds) / 1000;
  if (seconds >= 3600)
    return [NSString stringWithFormat:@"%lld:%02lld:%02lld", seconds / 3600, seconds / 60 % 60, seconds % 60];
  return [NSString stringWithFormat:@"%lld:%02lld", seconds / 60, seconds % 60];
}

- (NSString *)french:(NSString *)french english:(NSString *)english {
  return _state.french ? french : english;
}

- (NSButton *)button:(SEL)action {
  PhemiosDvdButton *button = [PhemiosDvdButton new];
  button.bordered = NO;
  button.imagePosition = NSImageOnly;
  button.contentTintColor = NSColor.whiteColor;
  button.refusesFirstResponder = YES;
  button.target = self;
  button.action = action;
  [button.widthAnchor constraintEqualToConstant:32].active = YES;
  [button.heightAnchor constraintEqualToConstant:32].active = YES;
  return button;
}

- (void)symbol:(NSString *)name label:(NSString *)label on:(NSButton *)button {
  if (![button.accessibilityLabel isEqualToString:label] || ![button.identifier isEqualToString:name]) {
    NSImage *image = nil;
    if (@available(macOS 11.0, *))
      image = [[NSImage imageWithSystemSymbolName:name accessibilityDescription:label]
          imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:17
                                                                                       weight:NSFontWeightMedium]];
    button.image = image;
    // Older systems have no symbols; the name remains usable.
    button.title = label;
    button.imagePosition = image ? NSImageOnly : NSNoImage;
    button.identifier = name;
    button.toolTip = label;
    button.accessibilityLabel = label;
  }
}

- (NSTextField *)timeLabel {
  NSTextField *label = [NSTextField labelWithString:@"0:00"];
  label.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightRegular];
  label.textColor = NSColor.whiteColor;
  [label setContentCompressionResistancePriority:NSLayoutPriorityRequired
                                  forOrientation:NSLayoutConstraintOrientationHorizontal];
  return label;
}

- (PhemiosDvdSlider *)slider:(SEL)action {
  PhemiosDvdSlider *slider = [PhemiosDvdSlider sliderWithValue:0 minValue:0 maxValue:1 target:self action:action];
  slider.continuous = YES;
  slider.refusesFirstResponder = YES;
  return slider;
}

- (instancetype)initWithView:(NSView *)view {
  if (!(self = [super init])) return nil;
  _window = view.window;
  _moved = NSProcessInfo.processInfo.systemUptime;
  _panel = [[PhemiosDvdPanel alloc] initWithContentRect:NSMakeRect(0, 0, 480, 56)
                                              styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                                                backing:NSBackingStoreBuffered
                                                  defer:NO];
  _panel.opaque = NO;
  _panel.backgroundColor = NSColor.clearColor;
  _panel.hasShadow = NO;
  _panel.releasedWhenClosed = NO;
  _panel.hidesOnDeactivate = NO;
  _panel.becomesKeyOnlyIfNeeded = YES;
  _panel.collectionBehavior = NSWindowCollectionBehaviorFullScreenAuxiliary;
  _panel.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
  _panel.alphaValue = 0;
  _panel.ignoresMouseEvents = YES;

  _bar = [NSVisualEffectView new];
  _bar.material = NSVisualEffectMaterialHUDWindow;
  _bar.blendingMode = NSVisualEffectBlendingModeBehindWindow;
  _bar.state = NSVisualEffectStateActive;
  _bar.wantsLayer = YES;
  _bar.layer.cornerRadius = 12;
  _bar.layer.masksToBounds = YES;
  _panel.contentView = _bar;

  _previous = [self button:@selector(previous:)];
  _play = [self button:@selector(play:)];
  _next = [self button:@selector(next:)];
  _full = [self button:@selector(fullScreen:)];
  _elapsed = [self timeLabel];
  _total = [self timeLabel];
  _seek = [self slider:@selector(seek:)];
  _volume = [self slider:@selector(volume:)];
  [_volume.widthAnchor constraintEqualToConstant:72].active = YES;
  [_seek setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  NSStackView *row = [NSStackView stackViewWithViews:@[ _previous, _play, _next, _elapsed, _seek, _total, _volume, _full ]];
  row.spacing = 8;
  row.edgeInsets = NSEdgeInsetsMake(0, 12, 0, 12);
  row.translatesAutoresizingMaskIntoConstraints = NO;
  [_bar addSubview:row];
  [NSLayoutConstraint activateConstraints:@[
    [row.leadingAnchor constraintEqualToAnchor:_bar.leadingAnchor],
    [row.trailingAnchor constraintEqualToAnchor:_bar.trailingAnchor],
    [row.topAnchor constraintEqualToAnchor:_bar.topAnchor],
    [row.bottomAnchor constraintEqualToAnchor:_bar.bottomAnchor],
  ]];

  [_window addChildWindow:_panel ordered:NSWindowAbove];
  [self place:nil];
  NSNotificationCenter *center = NSNotificationCenter.defaultCenter;
  for (NSNotificationName name in @[ NSWindowDidResizeNotification, NSWindowDidMoveNotification,
                                     NSWindowDidEnterFullScreenNotification, NSWindowDidExitFullScreenNotification ])
    [center addObserver:self selector:@selector(place:) name:name object:_window];
  _tracking = [[NSTrackingArea alloc] initWithRect:NSZeroRect
                                           options:NSTrackingMouseMoved | NSTrackingMouseEnteredAndExited |
                                                   NSTrackingActiveAlways | NSTrackingInVisibleRect
                                             owner:self
                                          userInfo:nil];
  [view addTrackingArea:_tracking];
  __weak PhemiosDvdControls *weak = self;
  _keys = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                                handler:^NSEvent *(NSEvent *event) {
                                                  PhemiosDvdControls *held = weak;
                                                  return held && [held key:event] ? nil : event;
                                                }];
  _timer = [NSTimer timerWithTimeInterval:0.2 target:self selector:@selector(tick:) userInfo:nil repeats:YES];
  // The common modes keep the bar alive while a slider or the window is being dragged.
  [NSRunLoop.mainRunLoop addTimer:_timer forMode:NSRunLoopCommonModes];
  return self;
}

- (BOOL)isFullScreen { return (_window.styleMask & NSWindowStyleMaskFullScreen) != 0; }

- (BOOL)key:(NSEvent *)event {
  if (event.window != _window) return NO;
  if (event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagControl | NSEventModifierFlagOption))
    return NO;
  int32_t input;
  switch (event.keyCode) {
    case 49: input = Space; break;
    case 123: input = Left; break;
    case 124: input = Right; break;
    case 125: input = Down; break;
    case 126: input = Up; break;
    case 36: case 76: input = Enter; break;
    case 53:
      if (!self.isFullScreen) return NO;
      [_window toggleFullScreen:nil];
      return YES;
    default:
      // F is matched by its letter, which moves with the keyboard layout.
      if (![event.charactersIgnoringModifiers.lowercaseString isEqualToString:@"f"]) return NO;
      if (!event.isARepeat) [_window toggleFullScreen:nil];
      return YES;
  }
  // Holding an arrow keeps seeking; holding Space must not flicker between two states.
  if (!event.isARepeat || (input != Space && input != Enter)) phemios_dvd_input(input, 0);
  return YES;
}

- (void)mouseMoved:(NSEvent *)event { _moved = NSProcessInfo.processInfo.systemUptime; [self tick:nil]; }
- (void)mouseEntered:(NSEvent *)event { [self mouseMoved:event]; }
- (void)mouseExited:(NSEvent *)event {}

- (void)place:(NSNotification *)note {
  NSRect content = [_window convertRectToScreen:[_window contentLayoutRect]];
  CGFloat width = MIN(760, MAX(200, NSWidth(content) - 32));
  [_panel setFrame:NSMakeRect(NSMidX(content) - width / 2, NSMinY(content) + 20, width, 56) display:YES];
  // A narrow window keeps transport and the timeline; volume remains in Phémios.
  _volume.hidden = width < 520;
}

- (void)tick:(NSTimer *)timer {
  BOOL within = _shown && NSPointInRect(NSEvent.mouseLocation, _panel.frame);
  double idle = NSProcessInfo.processInfo.systemUptime - _moved;
  BOOL visible = _state.ready && _window.visible && !_window.miniaturized &&
                 phemios_dvd_bar_visible(_state.menu, _state.paused, within || _seeking || _changingVolume, idle);
  if (visible == _shown) return;
  _shown = visible;
  _panel.ignoresMouseEvents = !visible;
  [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
    context.duration = NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion ? 0 : 0.18;
    self->_panel.animator.alphaValue = visible ? 1 : 0;
  }];
  if (!visible && !_state.menu && _window.isKeyWindow && NSPointInRect(NSEvent.mouseLocation, _window.frame))
    [NSCursor setHiddenUntilMouseMoves:YES];
}

- (void)previous:(id)sender { phemios_dvd_input(Previous, 0); }
- (void)play:(id)sender { phemios_dvd_input(Space, 0); }
- (void)next:(id)sender { phemios_dvd_input(Next, 0); }
- (void)fullScreen:(id)sender { [_window toggleFullScreen:nil]; }

static BOOL dragging(void) {
  NSEventType type = NSApp.currentEvent.type;
  return type == NSEventTypeLeftMouseDown || type == NSEventTypeLeftMouseDragged;
}
- (void)seek:(NSSlider *)sender {
  _seeking = dragging();
  _elapsed.stringValue = clockText((int64_t)sender.doubleValue);
  if (!_seeking) phemios_dvd_input(SeekTo, sender.doubleValue);
}
- (void)volume:(NSSlider *)sender {
  _changingVolume = dragging();
  phemios_dvd_input(Volume, sender.doubleValue);
}

- (void)update:(PhemiosDvdView)state {
  _state = state;
  [self symbol:state.paused ? @"play.fill" : @"pause.fill"
         label:state.paused ? [self french:@"Reprendre" english:@"Resume"] : [self french:@"Mettre en pause" english:@"Pause"]
            on:_play];
  [self symbol:@"backward.end.fill" label:[self french:@"Chapitre précédent" english:@"Previous chapter"] on:_previous];
  [self symbol:@"forward.end.fill" label:[self french:@"Chapitre suivant" english:@"Next chapter"] on:_next];
  BOOL full = self.isFullScreen;
  [self symbol:full ? @"arrow.down.right.and.arrow.up.left" : @"arrow.up.left.and.arrow.down.right"
         label:full ? [self french:@"Quitter le plein écran" english:@"Exit full screen"]
                    : [self french:@"Plein écran" english:@"Full screen"]
            on:_full];
  _previous.enabled = state.chapter > 0;
  _next.enabled = state.chapter + 1 < state.chapters;
  _seek.accessibilityLabel = [self french:@"Position dans le DVD" english:@"DVD position"];
  _volume.accessibilityLabel = [self french:@"Volume" english:@"Volume"];
  _seek.enabled = state.duration > 0;
  _total.stringValue = clockText(state.duration);
  if (!_seeking) {
    _seek.maxValue = MAX(1, (double)state.duration);
    _seek.doubleValue = (double)state.position;
    _elapsed.stringValue = clockText(state.position);
  }
  _seek.accessibilityValueDescription = _elapsed.stringValue;
  if (!_changingVolume) _volume.doubleValue = state.volume;
  [self tick:nil];
}

- (void)close {
  [_timer invalidate];
  if (_keys) [NSEvent removeMonitor:_keys];
  _keys = nil;
  [NSNotificationCenter.defaultCenter removeObserver:self];
  [_window.contentView removeTrackingArea:_tracking];
  [_window removeChildWindow:_panel];
  [_panel orderOut:nil];
  _window = nil;
}
@end

static PhemiosDvdControls *controls;

void phemios_dvd_controls_open(void *view) {
  controls = [[PhemiosDvdControls alloc] initWithView:(__bridge NSView *)view];
}
void phemios_dvd_controls_update(PhemiosDvdView state) {
  dispatch_async(dispatch_get_main_queue(), ^{ [controls update:state]; });
}
void phemios_dvd_controls_close(void) {
  dispatch_async(dispatch_get_main_queue(), ^{
    [controls close];
    controls = nil;
  });
}
