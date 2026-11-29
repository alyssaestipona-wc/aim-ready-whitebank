import type {
  DisbursementConfig,
  DisbursementDestination,
} from '../applications/policy';

export type ResolvedDisbursement = {
  type: DisbursementDestination['type'];
  ref: string;
  label: string;
  amount: number;
};

function resolveOne(
  destination: DisbursementDestination,
  amount: number,
  borrowerId: string,
): ResolvedDisbursement {
  if (destination.type === 'borrower_account') {
    const ref = `SIM-${borrowerId}`;
    return {
      type: 'borrower_account',
      ref,
      label: 'your Kalinaw account',
      amount,
    };
  }
  return {
    type: 'third_party',
    ref: destination.ref,
    label: destination.label,
    amount,
  };
}

/**
 * Resolves a product's disbursement configuration, a principal (centavos),
 * and the borrower's id into one or more concrete disbursement records.
 *
 * `split`'s two amounts are computed so they always sum exactly to
 * `principal`: the first split rounds its percentage share, and the
 * second takes whatever remains - never independently rounded, so there
 * is never a stray centavo of silent drift (AGENTS.md's money rule).
 */
export function resolveDisbursements(
  config: DisbursementConfig,
  principal: number,
  borrowerId: string,
): ResolvedDisbursement[] {
  if (config.mode === 'full') {
    return [resolveOne(config.destination, principal, borrowerId)];
  }
  const [first, second] = config.splits;
  const firstAmount = Math.round((principal * first.pct) / 100);
  const secondAmount = principal - firstAmount;
  return [
    resolveOne(first.destination, firstAmount, borrowerId),
    resolveOne(second.destination, secondAmount, borrowerId),
  ];
}
