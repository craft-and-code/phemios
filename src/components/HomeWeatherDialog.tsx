import { searchWeatherLocations, requestWeatherPosition } from "../home/weather";
import {
  HomeWeatherDialogView,
  type HomeWeatherDialogViewProps,
} from "./home-dashboard/WeatherDialogView";
export type HomeWeatherDialogProps = Omit<HomeWeatherDialogViewProps, "services"> & {
  services?: HomeWeatherDialogViewProps["services"] | undefined;
};
/** The host adapter supplies public weather services; the shared dialog presentation has no network imports. */
export function HomeWeatherDialog(props: HomeWeatherDialogProps) {
  return (
    <HomeWeatherDialogView
      {...props}
      services={
        props.services ?? { search: searchWeatherLocations, locate: requestWeatherPosition }
      }
    />
  );
}
