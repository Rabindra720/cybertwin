'use strict';

window.TWINGUARD_SCENARIOS = [
  {
    id: 'sensor',
    title: 'The Impossible Temperature',
    setting: 'A campus energy twin has just triggered a high-temperature warning. The control system is about to change the ventilation based on the reading.',
    objective: 'Work out which sensor is unreliable, then identify the readings the twin can safely trust.',
    system: [
      { name: 'North sensor', value: 'S-17 · 21.4 °C', status: 'Online' },
      { name: 'East sensor', value: 'S-18 · 21.6 °C', status: 'Online' },
      { name: 'South sensor', value: 'S-19 · 87.9 °C', status: 'Alert', alert: true },
      { name: 'Twin response', value: 'Ventilation change queued', status: 'Pending', alert: true }
    ],
    evidence: [
      {
        title: 'Telemetry snapshot · 14:02',
        content: `S-17: 21.4 °C
S-18: 21.6 °C
S-19: 87.9 °C
The same three values were reported by the twin and the sensor gateway.`
      },
      {
        title: 'Calibration and work-order log',
        content: `S-17: calibration valid until next month.
S-18: calibration completed at 13:55.
S-19: calibration expired yesterday; no maintenance work order is scheduled.`
      },
      {
        title: 'Building trend · last 30 minutes',
        content: 'The north and east readings have stayed within 0.3 °C of each other. S-19 changed from 21.5 °C to 87.9 °C in one sample.'
      }
    ],
    tasks: [
      {
        id: 'sensor-outlier',
        title: 'Trace the outlier',
        prompt: 'Enter the ID of the sensor that should be isolated from the twin. Use the calibration log and the trend—not just the highest reading.',
        placeholder: 'Sensor ID, for example S-17',
        success: 'That feed is the inconsistent one. The twin pauses the pending ventilation change while you check the remaining data.'
      },
      {
        id: 'trusted-pair',
        title: 'Choose a trusted baseline',
        prompt: 'Enter the two sensors that agree closely and have valid calibration. Separate the IDs with a comma.',
        placeholder: 'Two IDs, for example S-17, S-18',
        success: 'The two readings corroborate each other. The twin can continue using this verified baseline.'
      }
    ],
    completeMessage: 'The unsafe control change was stopped, the faulty feed was isolated, and trusted readings remain available.',
    completionSystem: [
      { name: 'North sensor', value: 'S-17 · 21.4 °C', status: 'Trusted' },
      { name: 'East sensor', value: 'S-18 · 21.6 °C', status: 'Trusted' },
      { name: 'South sensor', value: 'S-19 · Isolated', status: 'Quarantined' },
      { name: 'Twin response', value: 'Change paused', status: 'Safe' }
    ]
  },
  {
    id: 'access',
    title: 'The 02:14 Login',
    setting: 'A factory digital twin has reported an active maintenance session outside the approved service window. A production change is waiting in the same session.',
    objective: 'Connect the unusual login to its account, then identify the exact session that must be contained.',
    system: [
      { name: 'Current session', value: '2 active sessions', status: 'Review' },
      { name: 'Work orders', value: '1 approved · daytime', status: 'No match', alert: true },
      { name: 'Production change', value: 'Waiting for approval', status: 'Paused' },
      { name: 'Audit records', value: 'Available', status: 'Preserve' }
    ],
    evidence: [
      {
        title: 'Authentication events',
        content: `01:48 · operator-lina · SESSION-B2 · known workstation
02:14 · maint-service-04 · SESSION-A7 · unrecognized gateway
Both sessions are still listed as active.`
      },
      {
        title: 'Maintenance roster',
        content: 'The approved maintenance window is 09:00–11:00. The work order covers routine inspection only; no overnight activity or production change is listed.'
      },
      {
        title: 'Session audit detail',
        content: 'SESSION-B2 began at 01:48 from the registered operator workstation. SESSION-A7 began at 02:14 from gateway GW-77, which is not on the approved device list.'
      }
    ],
    tasks: [
      {
        id: 'account-id',
        title: 'Identify the account',
        prompt: 'Which account is tied to the unrecognized gateway and has no matching overnight work order? Enter the exact account ID.',
        placeholder: 'Account ID',
        success: 'You found the account associated with the unapproved access. Keep the audit evidence intact.'
      },
      {
        id: 'session-id',
        title: 'Contain the correct session',
        prompt: 'Enter the session ID that should be revoked. Check the gateway and timestamp so you do not interrupt the legitimate operator.',
        placeholder: 'Session ID',
        success: 'The suspicious session is contained. The legitimate operator session and audit record are preserved.'
      }
    ],
    completeMessage: 'The questionable access was contained without shutting down the whole twin or deleting the evidence.',
    completionSystem: [
      { name: 'Current session', value: 'SESSION-A7 revoked', status: 'Contained' },
      { name: 'Work orders', value: 'No overnight match', status: 'Escalated' },
      { name: 'Production change', value: 'Still paused', status: 'Protected' },
      { name: 'Audit records', value: 'Preserved for review', status: 'Available' }
    ]
  },
  {
    id: 'update',
    title: 'The Update That Does Not Match',
    setting: 'A new connector package is waiting to update the transport twin. The release arrived from a mirror not normally used by the operations team.',
    objective: 'Compare the package with the signed release information, stop an unsafe rollout, and preserve the known-good version.',
    system: [
      { name: 'Incoming package', value: 'Version 4.9.0', status: 'Unverified', alert: true },
      { name: 'Release source', value: 'mirror-7', status: 'Unknown', alert: true },
      { name: 'Live connector', value: 'Version 4.8.2', status: 'Verified' },
      { name: 'Deployment queue', value: 'Rollout starts in 02:00', status: 'Pending', alert: true }
    ],
    evidence: [
      {
        title: 'Signed release manifest',
        content: `Approved version: 4.9.0
SHA-256 prefix: A91C-77DE
Release channel: operations-approved`
      },
      {
        title: 'Received package record',
        content: `Package version: 4.9.0
SHA-256 prefix: B530-11AA
Source: mirror-7
The package metadata says “approved,” but the manifest signature has not been verified.`
      },
      {
        title: 'Recovery status',
        content: 'The live connector is still on verified version 4.8.2. A tested recovery point is available. The deployment queue will start automatically unless it is stopped.'
      },
      {
        title: 'Change-window briefing',
        content: 'Operations wants the update before the 18:00 maintenance window because it addresses a compatibility issue. Version 4.8.2 remains operational until then. Release procedure requires a trusted signed package, isolated testing, a confirmed recovery plan, and change approval; the procedure does not allow skipping these checks.'
      }
    ],
    tasks: [
      {
        id: 'hold-command',
        title: 'Stop the unsafe rollout',
        prompt: 'The package version matches, but the fingerprint and source do not. Enter the one-word command that should be sent to the deployment queue.',
        placeholder: 'Command',
        success: 'The rollout is on hold. The mismatch can be investigated without changing the live twin.'
      },
      {
        id: 'live-version',
        title: 'Protect the known-good state',
        prompt: 'Which verified connector version should remain live while the package is reviewed? Enter the version exactly as shown in the recovery evidence.',
        placeholder: 'Version number',
        success: 'The known-good version stays in place and the tested recovery point remains available.'
      },
      {
        id: 'fingerprint-differences',
        title: 'Verify the integrity mismatch',
        prompt: 'Compare the approved prefix A91C-77DE with the received prefix B530-11AA. How many character positions differ? Enter the count.',
        placeholder: 'Number of differing positions',
        success: 'All eight positions differ. You have documented the integrity mismatch before escalation.'
      },
      {
        id: 'release-decision',
        hintCount: 2,
        title: 'Make the release decision',
        prompt: 'Operations wants the update before the maintenance window, but the received package is unverified. Using the release procedure and recovery evidence, enter the seven action keywords in the safest order, separated by commas. Approve rollout only if every required check passes.',
        placeholder: 'Seven actions, in order',
        success: 'You kept urgency from overriding the release controls: contain the package, preserve evidence, obtain and verify a trusted release, test it safely, confirm recovery, and approve only after the gates pass.'
      }
    ],
    completeMessage: 'The unverified package was kept out of production, and the known-good connector remains available for operations.',
    completionSystem: [
      { name: 'Incoming package', value: 'Held for review', status: 'Quarantined' },
      { name: 'Release source', value: 'Fingerprint mismatch', status: 'Escalated' },
      { name: 'Live connector', value: 'Version 4.8.2', status: 'Verified' },
      { name: 'Deployment queue', value: 'Stopped', status: 'Safe' }
    ]
  }
];
