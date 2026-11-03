/** Fictional provider response; tests never contact a weather or location service. */
export const weatherFixture = () => ({
  current_units: { temperature_2m: "°C" },
  current: { time: "2026-11-03T14:00", temperature_2m: 18.5, weather_code: 2, is_day: 1 },
  daily_units: { temperature_2m_min: "°C", temperature_2m_max: "°C" },
  daily: {
    time: [
      "2026-11-03",
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
      "2026-11-08",
      "2026-11-09",
    ],
    temperature_2m_min: [8, 9, 10, 7, 6, 5, 4],
    temperature_2m_max: [18, 19, 20, 17, 16, 15, 14],
    weather_code: [0, 61, 97, 3, 0, 2, 61],
  },
});
