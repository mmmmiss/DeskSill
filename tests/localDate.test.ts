import { afterEach, describe, expect, it } from 'vitest';
import { buildBackupFileName, formatLocalDate } from '../electron/utils/localDate';

const originalTz = process.env.TZ;

function restoreTimezone(): void {
  if (originalTz === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = originalTz;
  }
}

afterEach(() => {
  restoreTimezone();
});

describe('local date formatting', () => {
  it('uses the local calendar date instead of the UTC date', () => {
    process.env.TZ = 'America/New_York';
    // 22:30 on Jan 1 in New York is already Jan 2 in UTC.
    const date = new Date('2027-01-02T03:30:00.000Z');

    expect(date.toISOString().slice(0, 10)).toBe('2027-01-02');
    expect(formatLocalDate(date)).toBe('2027-01-01');
  });

  it('formats the backup filename with the local date around midnight', () => {
    process.env.TZ = 'Asia/Shanghai';
    const beforeMidnight = new Date('2027-01-01T15:59:59.000Z');
    const afterMidnight = new Date('2027-01-01T16:00:00.000Z');

    expect(buildBackupFileName(beforeMidnight)).toBe('DeskSill备份-2027-01-01.zip');
    expect(buildBackupFileName(afterMidnight)).toBe('DeskSill备份-2027-01-02.zip');
  });
});
