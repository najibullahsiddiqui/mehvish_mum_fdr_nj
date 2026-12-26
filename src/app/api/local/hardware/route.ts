import { jsonOk, routeError } from "@/lib/api";
import { assessHardware } from "@/lib/hardware/assess";

export async function GET() {
  try {
    return jsonOk(await assessHardware());
  } catch (error) {
    return routeError(error);
  }
}
