// Obsidian's copy of Moment. Its types there can't be called, so this gives them back their call.

import { moment as shared } from 'obsidian';
import type { Moment, MomentInput } from 'moment';

export const moment = shared as unknown as (input?: MomentInput, format?: string, strict?: boolean) => Moment;
