import type { DisbursementConfig } from '../applications/policy';
import { resolveDisbursements } from './disbursement';

const BORROWER_ID = '99999999-9999-9999-9999-999999999999';

describe('resolveDisbursements', () => {
  it('resolves a full borrower_account destination for the whole principal', () => {
    const config: DisbursementConfig = {
      mode: 'full',
      destination: { type: 'borrower_account' },
    };
    const result = resolveDisbursements(config, 100_000_00, BORROWER_ID);
    expect(result).toEqual([
      {
        type: 'borrower_account',
        ref: `SIM-${BORROWER_ID}`,
        label: 'your Kalinaw account',
        amount: 100_000_00,
      },
    ]);
  });

  it('resolves a full third_party destination for the whole principal, verbatim', () => {
    const config: DisbursementConfig = {
      mode: 'full',
      destination: {
        type: 'third_party',
        ref: 'ESCROW-ACME-01',
        label: 'ACME Developer Escrow',
      },
    };
    const result = resolveDisbursements(config, 250_000_00, BORROWER_ID);
    expect(result).toEqual([
      {
        type: 'third_party',
        ref: 'ESCROW-ACME-01',
        label: 'ACME Developer Escrow',
        amount: 250_000_00,
      },
    ]);
  });

  it('splits between two destinations with the second absorbing the rounding remainder', () => {
    const config: DisbursementConfig = {
      mode: 'split',
      splits: [
        { destination: { type: 'borrower_account' }, pct: 70 },
        {
          destination: {
            type: 'third_party',
            ref: 'ESCROW-ACME-01',
            label: 'ACME Developer Escrow',
          },
          pct: 30,
        },
      ],
    };
    // 100,001 centavos * 70% = 70,000.7 -> rounds to 70,001; the
    // remainder (30,000) must still make the two amounts sum exactly to
    // the principal, proving no centavo is silently dropped.
    const principal = 100_001;
    const result = resolveDisbursements(config, principal, BORROWER_ID);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      type: 'borrower_account',
      ref: `SIM-${BORROWER_ID}`,
      label: 'your Kalinaw account',
      amount: 70_001,
    });
    expect(result[1]).toEqual({
      type: 'third_party',
      ref: 'ESCROW-ACME-01',
      label: 'ACME Developer Escrow',
      amount: 30_000,
    });
    expect(result[0].amount + result[1].amount).toBe(principal);
  });
});
