import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTime, scheduleText } from "../src/schedule.js";

test("cron line runs spin --auto daily and escapes %", () => {
  const s = scheduleText("linux", "/usr/bin/node", "/app/cli.js", "/home/me/Down 100%", "07:05");
  assert.match(s, /^5 7 \* \* \* "\/usr\/bin\/node" "\/app\/cli.js" spin "\/home\/me\/Down 100\\%" --auto >> /m);
});

test("launchd plist has the time and escapes XML", () => {
  const s = scheduleText("mac", "/n", "/c.js", "/Users/me/A&B", "21:30");
  assert.match(s, /<integer>21<\/integer><key>Minute<\/key><integer>30<\/integer>/);
  assert.match(s, /<string>\/Users\/me\/A&amp;B<\/string>/);
});

test("windows uses schtasks", () => {
  assert.match(scheduleText("windows", "C:\\node.exe", "C:\\c.js", "C:\\Users\\me\\Inbox", "09:00"), /schtasks \/Create \/SC DAILY \/ST 09:00/);
});

test("bad times are refused", () => {
  assert.throws(() => parseTime("25:00"));
  assert.throws(() => parseTime("9am"));
  assert.deepEqual(parseTime("9:15"), { hour: 9, minute: 15 });
});
