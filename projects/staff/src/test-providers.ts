import { STAFF_APP } from './lib/staff-app';
import { TEST_APP } from './lib/staff-app.fixture';

export default [{ provide: STAFF_APP, useValue: TEST_APP }];
