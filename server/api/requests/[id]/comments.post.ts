import {
  defineEventHandler,
  getRouterParam,
  readBody,
  setResponseStatus,
} from "h3";
import { requireUser } from "../../../utils/auth";
import { addComment, requestId } from "../../../utils/requests";
import { commentSchema, parseInput } from "../../../utils/schemas";
export default defineEventHandler(async (event) => {
  const user = requireUser(event),
    id = requestId(getRouterParam(event, "id"));
  const body = await readBody<unknown>(event);
  const text =
    body && typeof body === "object" && "text" in body ? body.text : undefined;
  const input = parseInput(commentSchema, { request_id: id, text });
  const result = await addComment(id, user, input.text);
  setResponseStatus(event, 201);
  return result;
});
