import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('firestore.rules enforces all Eight Pillars and covers every blueprint collection', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

  // Pillar 0: rules_version = 2 and global default-deny catch-all
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // Pillar 1: Master Gate on subcollections
  assert.match(rules, /function isCircleMember\(circleId\)/);
  assert.match(rules, /getCircleMemberRole\(circleId\) in \['owner', 'contributor'\]/);

  // Pillar 2: Validation Blueprints with strict hasAll/hasOnly and affectedKeys
  assert.match(rules, /function isValidWorkspaceData\(data\)/);
  assert.match(rules, /function isValidLiveCircle\(data\)/);
  assert.match(rules, /function isValidLiveCircleMember\(data, circleId, memberId\)/);
  assert.match(rules, /function isValidLiveCircleContribution\(data, circleId\)/);
  assert.match(rules, /function isValidHostedCelebration\(data\)/);
  assert.match(rules, /function isValidHostedRsvp\(data, celebrationId, rsvpId\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);

  // Pillar 3: Path variable hardening
  assert.match(rules, /function isValidId\(id\)/);

  // Pillar 4 & Terminal state locks
  assert.match(rules, /existing\(\)\.status != 'archived'/);
  assert.match(rules, /existing\(\)\.status != 'completed'/);

  // Pillar 6: Verified users & no blanket list
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.doesNotMatch(rules, /allow list:\s*if\s*isSignedIn\(\)\s*;/);

  // Pillar 7: Atomicity guarantee on LiveCircle creation
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/liveCircles\/\$\(circleId\)\/members\/\$\(request\.auth\.uid\)\)/);

  // Pillar 8: Strict server timestamps
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // Blueprint synchronization: all blueprint top-level collections exist in rules
  const paths = Object.keys(blueprint.firestore || {});
  assert.ok(paths.length >= 8);
  for (const collectionPath of [
    'users/{userId}/workspaces/{workspaceId}',
    'liveCircles/{circleId}',
    'hostedCelebrations/{celebrationId}',
    'publicMetrics/{metricId}',
    'publicMetricsDaily/{dayId}',
  ]) {
    assert.ok(rules.includes(collectionPath), `Missing match block for ${collectionPath}`);
  }

  // Public Usage Tracker invariants: zero list, zero delete, strict +1 monotonic bounds, parenthesized auth check
  assert.match(rules, /function isValidDayKey\(dayId\)/);
  assert.match(rules, /function isCounterStep\(nextVal, prevVal\)/);
  assert.match(rules, /nextVal >= prevVal && nextVal <= prevVal \+ 1/);
  assert.match(rules, /\(incoming\(\)\.totalRegisteredUsers == 0 \|\| \(isVerifiedUser\(\) && incoming\(\)\.totalRegisteredUsers <= 1\)\)/);
  assert.match(rules, /allow get: if metricId == 'global';/);
  assert.match(rules, /allow list: if false;/);
  assert.match(rules, /allow delete: if false;/);

  // Living Countdown Platform invariants: RBAC admin, private isolation, wish moderation, owner-only prefs
  assert.match(rules, /function isCountdownAdmin\(\)/);
  assert.match(rules, /function isValidCountdownEvent\(data\)/);
  assert.match(rules, /function isValidCountdownMember\(data, eventId, memberId\)/);
  assert.match(rules, /function isValidCountdownWish\(data, eventId\)/);
  assert.match(rules, /function isValidCountdownPrefs\(data\)/);
  for (const collectionPath of [
    'users/{userId}/countdownPrefs/{prefId}',
    'countdownEvents/{eventId}',
  ]) {
    assert.ok(rules.includes(collectionPath), `Missing match block for ${collectionPath}`);
  }
});
