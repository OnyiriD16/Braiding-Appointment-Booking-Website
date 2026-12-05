import { GET as runReminders } from "../reminders/route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runReminders(request);
}
