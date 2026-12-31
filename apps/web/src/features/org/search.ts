import {
  type InferSearch,
  listSearchSchema,
  optionalBoolean,
  optionalEnum,
  optionalText,
  uuid,
  yearParam,
} from "@/shared/lib/search";
import { originSearchParam } from "@/app/navigation-origin";

export const divisionListSearchSchema = listSearchSchema({
  q: optionalText(100),
  archived: optionalBoolean,
  new: optionalEnum(["division"]),
});

export type DivisionListSearch = InferSearch<typeof divisionListSearchSchema>;

export const divisionTeamsSearchSchema = listSearchSchema({
  activity: optionalEnum(["open"]),
  year: yearParam,
  q: optionalText(100),
  new: optionalEnum(["team"]),
  team: uuid,
  about: optionalEnum(["mission", "vision", "division"]),
  editMission: uuid,
  from: originSearchParam,
});

export type DivisionTeamsSearch = InferSearch<typeof divisionTeamsSearchSchema>;
