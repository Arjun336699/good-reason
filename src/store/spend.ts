import "server-only";
import { db } from "./db";

/**
 * The link is public and every run costs money, so the whole app shares one budget a day.
 */
export const dailyBudgetUsd = () => Number(process.env.DAILY_BUDGET_USD) || 10;

/**
 * Held back while a run works, and given back when it is done. Without this, a hundred
 * runs could start in the same second, before any of them has cost a cent.
 */
const HOLD_USD = 0.5;

/**
 * Nobody says what a call cost that is broken off. A stopped run breaks off the calls of one
 * step, and no step has cost more than this.
 */
export const BROKEN_OFF_USD = 0.15;

/** Runs that are still at work may give some of what they hold back. */
export const NO_ROOM =
  "There's no room for another run in today's budget for research. Try again in a few minutes, or tomorrow.";

const today = () => new Date().toISOString().slice(0, 10);

/** Holds back the price of one run. Null when today's budget has no room for it. */
export async function holdBudget(): Promise<(() => Promise<void>) | null> {
  const day = today();
  const held = await (await db()).query(
    `insert into day_cost (day, usd)
     select $1, $2::float8 where $2::float8 <= $3::float8
     on conflict (day) do update set usd = day_cost.usd + excluded.usd
      where day_cost.usd + excluded.usd <= $3::float8
     returning day`,
    [day, HOLD_USD, dailyBudgetUsd()],
  );
  return held.length > 0 ? () => add(day, -HOLD_USD) : null;
}

export async function addSpend(usd: number): Promise<void> {
  if (usd > 0) await add(today(), usd);
}

async function add(day: string, usd: number): Promise<void> {
  await (await db()).query(
    `insert into day_cost (day, usd) values ($1, $2)
     on conflict (day) do update set usd = day_cost.usd + excluded.usd`,
    [day, usd],
  );
}

export async function budgetIsSpent(): Promise<boolean> {
  const rows = await (await db()).query<{ usd: number }>(
    "select usd from day_cost where day = $1",
    [today()],
  );
  return Number(rows[0]?.usd ?? 0) + HOLD_USD > dailyBudgetUsd();
}
