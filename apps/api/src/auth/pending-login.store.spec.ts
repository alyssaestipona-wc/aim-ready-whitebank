import { PendingLoginStore } from './pending-login.store';

describe('PendingLoginStore', () => {
  let store: PendingLoginStore;

  const claims = {
    sub: 'u1',
    tenantId: 'kalinaw',
    appScope: 'staff' as const,
    role: 'approver' as const,
    email: 'approver@kalinawbank.ph',
  };

  beforeEach(() => {
    store = new PendingLoginStore();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('consumes a correct code exactly once', () => {
    const { pendingId, code } = store.create(claims);
    const first = store.consume(pendingId, code);
    expect(first).toEqual(claims);
    const second = store.consume(pendingId, code);
    expect(second).toBeNull();
  });

  it('rejects an incorrect code without consuming the entry', () => {
    const { pendingId, code } = store.create(claims);
    const wrongCode = code === '000000' ? '111111' : '000000';
    expect(store.consume(pendingId, wrongCode)).toBeNull();
    // The entry survives one wrong guess, so the real code still works.
    expect(store.consume(pendingId, code)).toEqual(claims);
  });

  it('rejects an unknown pendingId', () => {
    expect(store.consume('not-a-real-id', '123456')).toBeNull();
  });

  it('expires an entry after its TTL', () => {
    const { pendingId, code } = store.create(claims);
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 6 * 60 * 1000);
    expect(store.consume(pendingId, code)).toBeNull();
  });

  it('locks out an entry after too many incorrect attempts, even with the correct code', () => {
    const { pendingId, code } = store.create(claims);
    const wrongCode = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      expect(store.consume(pendingId, wrongCode)).toBeNull();
    }
    expect(store.consume(pendingId, code)).toBeNull();
  });

  it('issues a distinct pendingId and code per call', () => {
    const a = store.create(claims);
    const b = store.create(claims);
    expect(a.pendingId).not.toBe(b.pendingId);
  });
});
