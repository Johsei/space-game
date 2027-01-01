// The one flight near the Earth (AP-20, AP-21, AP-32) on the core's interface, unchanged; and ships
// and stations from inside (AP-41).
import { type ShipFacts, shipFacts, ShipModel } from "./generated/index";

export {
  type BoatView, CountryGround, countryOffWayM, countryScene, type CountryScene, type FloorPlan, footScene, type FootScene, type GunShot, type Hardpoint, type FootView, type FootWalk, PersonDoing, PersonRole, type PlanBreach, type RideView, type Furniture, FurnitureKind, type Hunt, type Hunter, HunterMood, HuntLevel, type NearPerson, type NearPlace, type PlanArea, type PlanShaft,
  RoomKind, ShipWatch, standingLimitMPerS2, shipPlan, stationPlan, quarterPlan, quarterScene, railParts, railSeconds, railStops, type RailStop, type TripView,
  pathOf, SortieBody, type YardChamber, replayTrial, type Lesson, LessonStep, type ParkedShip, type PortScene, type ShipFacts, shipFacts, ShipModel, Sortie, type SortieApproach,
  SortieAttack, SortieClearance, SortieMark, type SortieOrbit, type SortieOrders, SortiePhase, SortiePointing, SortieReference, type SortieScene, type SortieShip,
  PassageHindrance, PassageLeg, type PassageOffer, PassagePace, type PassageView, SortieStart, SortieStation, type SortieVessel, type SortieView, SortieWarning, sortieScene, type TrialScene, trialScene, Troupe, bodyRow, VesselKind, type Waves,
} from "./generated/index";

const FACTS = new Map<ShipModel, ShipFacts>();

/** What one class can do; asked of the core once. */
export function factsOf(model: ShipModel): ShipFacts {
  if (FACTS.size === 0) for (const f of shipFacts()) FACTS.set(f.model, f);
  return FACTS.get(model)!;
}
