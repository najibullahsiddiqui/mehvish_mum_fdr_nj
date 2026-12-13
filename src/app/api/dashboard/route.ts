import { requestedChannelId } from "@/lib/channels/registry";
import { getDashboardData } from "@/lib/dashboard-data";
import { jsonOk, routeError } from "@/lib/api";

export async function GET(request: Request) {
  try {
    const data = await getDashboardData(requestedChannelId(request));
    return jsonOk(data);
  } catch (error) {
    return routeError(error);
  }
}
