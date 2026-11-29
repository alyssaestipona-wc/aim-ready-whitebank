import 'reflect-metadata';

import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { ApplicationsController } from './applications.controller';
import { CalculatorController } from './calculator.controller';
import type {
  ApplicationsService,
  EstimateResult,
} from './applications.service';

/** Reads `@Roles` metadata by identity, not by calling the method. */
const proto = ApplicationsController.prototype as unknown as Record<
  string,
  object
>;
function rolesOf(target: object): unknown {
  return Reflect.getMetadata(ROLES_KEY, target);
}

/**
 * Declarative route-gating check: the guard itself is unit-tested generically
 * (session-role.guard.spec.ts); this just proves each route carries the
 * `@Roles` metadata this change's spec requires, since a wrong or missing
 * decorator would silently open or lock a route with no other test catching it.
 */
describe('ApplicationsController roles', () => {
  const STAFF_ROLES = [
    'branch',
    'officer',
    'approver',
    'ops',
    'opssup',
    'risk',
    'compliance',
  ];

  it('restricts list/detail/governmentId to staff roles, not borrower', () => {
    expect(rolesOf(proto.list)).toEqual(STAFF_ROLES);
    expect(rolesOf(proto.detail)).toEqual(STAFF_ROLES);
    expect(rolesOf(proto.governmentId)).toEqual(STAFF_ROLES);
    expect(rolesOf(proto.queueCounts)).toEqual(STAFF_ROLES);
  });

  it('leaves create/close/mine/disclosure/loan borrower-only at the class level', () => {
    expect(rolesOf(ApplicationsController)).toEqual(['borrower']);
    expect(rolesOf(proto.create)).toBeUndefined();
    expect(rolesOf(proto.close)).toBeUndefined();
    expect(rolesOf(proto.mine)).toBeUndefined();
    expect(rolesOf(proto.disclosure)).toBeUndefined();
    expect(rolesOf(proto.loan)).toBeUndefined();
  });

  it('leaves saveDraft/getDraft borrower-only at the class level, no method override', () => {
    expect(rolesOf(proto.saveDraft)).toBeUndefined();
    expect(rolesOf(proto.getDraft)).toBeUndefined();
  });

  it('restricts decide to the approver role only, not every staff role', () => {
    expect(rolesOf(proto.decide)).toEqual(['approver']);
  });

  it('restricts pick to the officer role only, not every staff role', () => {
    expect(rolesOf(proto.pick)).toEqual(['officer']);
  });

  it('restricts requestInfo/resolveInfo to the officer role only, not every staff role', () => {
    expect(rolesOf(proto.requestInfo)).toEqual(['officer']);
    expect(rolesOf(proto.resolveInfo)).toEqual(['officer']);
  });

  it('restricts recommend to the officer role only, not every staff role', () => {
    expect(rolesOf(proto.recommend)).toEqual(['officer']);
  });

  it('restricts returnToOfficer to the approver role only, not every staff role', () => {
    expect(rolesOf(proto.returnToOfficer)).toEqual(['approver']);
  });

  it('restricts approvalsSummary and approvePreview to the approver role only, not every staff role', () => {
    expect(rolesOf(proto.approvalsSummary)).toEqual(['approver']);
    expect(rolesOf(proto.approvePreview)).toEqual(['approver']);
  });

  it('restricts uploadDocument and verifyDocument to the officer role only, not every staff role', () => {
    expect(rolesOf(proto.uploadDocument)).toEqual(['officer']);
    expect(rolesOf(proto.verifyDocument)).toEqual(['officer']);
  });

  it('restricts segregationOfDuties to the compliance role only, not every staff role', () => {
    expect(rolesOf(proto.segregationOfDuties)).toEqual(['compliance']);
  });

  it('restricts consentRecords to the compliance role only, not every staff role', () => {
    expect(rolesOf(proto.consentRecords)).toEqual(['compliance']);
  });

  it('restricts analyzeBankStatement to the officer role only, not every staff role', () => {
    expect(rolesOf(proto.analyzeBankStatement)).toEqual(['officer']);
  });

  it('restricts submitBooking to ops and checkBooking to opssup', () => {
    expect(rolesOf(proto.submitBooking)).toEqual(['ops']);
    expect(rolesOf(proto.checkBooking)).toEqual(['opssup']);
  });
});

/**
 * `CalculatorController` is its own controller specifically so the
 * no-authentication-required estimate route never inherits
 * `ApplicationsController`'s class-level `@Roles('borrower')` -
 * `@Public()` must be on this class, not merely assumed.
 */
describe('CalculatorController', () => {
  it('is marked @Public() at the class level', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, CalculatorController)).toBe(true);
  });

  it('delegates estimate requests to ApplicationsService.estimate unchanged', () => {
    const expected: EstimateResult = { ok: true, monthlyPayment: 12345 };
    const estimate = jest.fn().mockReturnValue(expected);
    const controller = new CalculatorController({
      estimate,
    } as unknown as ApplicationsService);

    const dto = { product: 'PL' as const, amount: 100000, tenor: 12 };
    const result = controller.estimate(dto);

    expect(estimate).toHaveBeenCalledWith(dto);
    expect(result).toBe(expected);
  });
});

describe('ApplicationsController draft routes', () => {
  function fakeReq(): { user: { sub: string; tenantId: string } } {
    return { user: { sub: 'borrower-1', tenantId: 'kalinaw' } };
  }

  it('saveDraft delegates to ApplicationsService.saveDraft with the caller identity, product, and body', async () => {
    const draft = {
      amount: 100000,
      tenor: null,
      income: null,
      obligations: null,
      purpose: null,
      consentCredit: null,
      consentData: null,
      consentTerms: null,
    };
    const saveDraft = jest.fn().mockResolvedValue(draft);
    const controller = new ApplicationsController({
      saveDraft,
    } as unknown as ApplicationsService);

    const dto = { amount: 100000 };
    const result = await controller.saveDraft(fakeReq() as never, 'PL', dto);

    expect(saveDraft).toHaveBeenCalledWith('borrower-1', 'kalinaw', 'PL', dto);
    expect(result).toEqual({ ok: true, draft });
  });

  it('getDraft delegates to ApplicationsService.getDraft with the caller identity and product', async () => {
    const getDraft = jest.fn().mockResolvedValue(null);
    const controller = new ApplicationsController({
      getDraft,
    } as unknown as ApplicationsService);

    const result = await controller.getDraft(fakeReq() as never, 'PL');

    expect(getDraft).toHaveBeenCalledWith('borrower-1', 'kalinaw', 'PL');
    expect(result).toEqual({ ok: true, draft: null });
  });
});
