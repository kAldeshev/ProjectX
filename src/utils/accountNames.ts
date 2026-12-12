import { Account, Transaction } from '../types';

/**
 * The name of the operation's account, or with `to` of the account a transfer goes to.
 * When the account has been deleted, the name kept on the operation (see useAccountsStore.remove).
 */
export function txAccountName(
  t: Pick<Transaction, 'accountId' | 'toAccountId' | 'accountName' | 'toAccountName'>,
  accounts: Account[],
  to = false,
): string | undefined {
  const id = to ? t.toAccountId : t.accountId;
  if (!id) return undefined;
  return accounts.find(a => a.id === id)?.name ?? (to ? t.toAccountName : t.accountName);
}
