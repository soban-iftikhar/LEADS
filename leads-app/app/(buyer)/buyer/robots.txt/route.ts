import { robotsResponse } from "@/server/http/robots";

export function GET(): Response {
  return robotsResponse("buyer");
}
