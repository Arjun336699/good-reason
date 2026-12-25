import "server-only";
import { db } from "./db";

/**
 * The link is public and every run costs money, so the whole app shares one budget a day.
 */
export const dailyBudgetUsd = () => Number(process.env.DAILY_BUDGET_USD) || 10;

const today = () => new Date().toISOString().slice(0, 10);

export async function addSpend(usd: number): Promise<void> {
  if (usd <= 0) return;
  await (await db()).query(
    `insert into spend (day, usd) values ($1, $2)
     on conflict (day) do update set usd = spend.usd + excluded.usd`,
    [today(), usd],
  );
}

export async function budgetIsSpent(): Promise<boolean> {
  const rows = await (await db()).query<{ usd: number }>(
    "select usd from spend where day = $1",
    [today()],
  );
  return Number(rows[0]?.usd ?? 0) >= dailyBudgetUsd();
}
