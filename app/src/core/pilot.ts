// Flying by hand (AP-11) on the core's interface. The types pass through unchanged.
export {
  FlightAdvice, type FlightControls, type FlightInstruments, FlightPointing, type FlightScene, type FlightState,
  FlightStation, FlightStatus, flightAdvance, flightDocked, flightInstruments, flightScene, flightUndock,
  type Quaternion, type Vector,
} from "./generated/index";
