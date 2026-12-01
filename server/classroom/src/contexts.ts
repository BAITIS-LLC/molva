// Studio course templates use familiar, location-neutral examples.
import { bannedStoryText } from "./storyworlds";

export interface ContextLesson {
  /** Lesson stub the Studio pipeline turns into a course lesson. */
  title: string;
  /** A practical, location-neutral example for the lesson. */
  hook: string;
  /** What the lesson practices (kept factual/curricular). */
  skill: string;
  durationSec: number;
}
export interface CourseContext {
  id: string;
  name: string;
  blurb: string;
  /** Subject tags the template is meant for (math, physics, …). */
  tags: string[];
  lessons: ContextLesson[];
}

export const COURSE_CONTEXTS: CourseContext[] = [
  {
    id: "point-arithmetic",
    name: "Everyday Arithmetic",
    blurb: "Practice addition, subtraction, multiplication and division with points.",
    tags: ["math", "arithmetic"],
    lessons: [
      { title: "Adding points", hook: "A notebook costs 35 points and a pen 12 — how many together?", skill: "addition", durationSec: 420 },
      { title: "Finding the difference", hook: "You have 100 points and spend 63 — how many remain?", skill: "subtraction", durationSec: 420 },
      { title: "Saving points", hook: "You save 20 points each week — how many after five weeks?", skill: "multiplication", durationSec: 480 },
      { title: "Sharing equally", hook: "Four friends share 280 points equally — how many each?", skill: "division", durationSec: 480 },
    ],
  },
  {
    id: "shopping-math",
    name: "Shopping Math",
    blurb: "Compare quantities, weights and prices to find the best value.",
    tags: ["math", "units", "fractions"],
    lessons: [
      { title: "Kilos and grams", hook: "A 750 g parcel is part of a 1 kg order — how much is left?", skill: "unit conversion", durationSec: 480 },
      { title: "Which pack is better value?", hook: "Compare 5 kg for 210 points with 2 kg for 92 points.", skill: "unit price", durationSec: 480 },
      { title: "Half and quarter", hook: "Add ½ kg and ¼ kg to find the total weight.", skill: "fractions", durationSec: 540 },
      { title: "Adding totals", hook: "Three orders contain 450, 620 and 380 items — how many altogether?", skill: "running totals", durationSec: 420 },
    ],
  },
  {
    id: "sports-scores",
    name: "Sports Scoreboard",
    blurb: "Compare scores, calculate averages and read data like a coach.",
    tags: ["math", "statistics", "reading-data"],
    lessons: [
      { title: "Reading the scorecard", hook: "A team scores 142 points in 20 minutes — how many per minute?", skill: "rate", durationSec: 480 },
      { title: "Average score", hook: "Scores of 23, 45, 67 and 12 — what is the average?", skill: "mean", durationSec: 540 },
      { title: "Catch-up pace", hook: "A team needs 180 points and has 96 after 12 rounds — how many per round to catch up?", skill: "rates under pressure", durationSec: 540 },
      { title: "Reading a chart", hook: "A team scores 84 points, then loses a turn — what changes on the chart?", skill: "reading charts", durationSec: 480 },
    ],
  },
  {
    id: "bus-timetable",
    name: "Bus Timetable",
    blurb: "Town routes and stops: time, distance and catching the right bus.",
    tags: ["math", "time", "measurement"],
    lessons: [
      { title: "Reading the timetable", hook: "Bus leaves 7:40, takes 35 min — when do you arrive?", skill: "time intervals", durationSec: 420 },
      { title: "Distance between stops", hook: "Stop A 0 km, Stop C 4.5 km — how far from A to C?", skill: "distance", durationSec: 420 },
      { title: "Which bus is faster?", hook: "Route 1: 12 km in 30 min, Route 2: 18 km in 45 min.", skill: "speed", durationSec: 540 },
      { title: "The last bus home", hook: "Buses every 40 min from 17:10 — after 18:00, which next?", skill: "schedules", durationSec: 480 },
    ],
  },
];

export const contextById = (id: string) => COURSE_CONTEXTS.find((c) => c.id === id);

/** Structural guard: template text is authored locally, but we still run the
 *  banned scan so a future edit can't sneak religious/political anchors into
 *  a course template. */
export function checkContext(c: CourseContext): string | null {
  return bannedStoryText(`${c.name} ${c.blurb} ${c.lessons.map((l) => `${l.title} ${l.hook} ${l.skill}`).join(" ")}`);
}
