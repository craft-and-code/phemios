/** These interface settings can also be transferred in a portable backup. */
export const portableAccountSettingKeys = [
  "phemios.appearance",
  "phemios.home.v1",
  "phemios.window.v1",
  "phemios.navigation.v1",
  "phemios.tools.v1",
  "phemios.duration",
  "phemios.keep-awake",
  "phemios.visualizer",
  "phemios.spectrum",
  "phemios.spectrum-style",
  "phemios.shortcuts.v1",
  "phemios.audio.v1",
] as const;

export const accountNameKey = "phemios.account-name.v1";
export const accountNameMaximumLength = 80;
export const moodColorsKey = "phemios.mood-colors.v1";
export const accountSettingKeys = [
  ...portableAccountSettingKeys,
  accountNameKey,
  moodColorsKey,
] as const;
