/** Compatibility exports share the same owner-bound reader with favourites. */
export {
  createPersonalTracks as createRatedTracks,
  type PersonalTrackScope as RatedTrackScope,
} from "./personal-tracks";
