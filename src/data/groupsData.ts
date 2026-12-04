export interface GroupMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

export interface GroupExpense {
  id: string;
  description: string;
  amount: number;
  paidBy: string;
  splitBetween: string[];
  date: string;
  category: string;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  members: GroupMember[];
  expenses: GroupExpense[];
  createdAt: string;
  createdBy?: number;
}

export interface DebtCalculation {
  from: string;
  to: string;
  amount: number;
}

export function calculateDebts(group: Group): DebtCalculation[] {
  const balances: Record<string, number> = {};
  
  // Initialize balances
  group.members.forEach(member => {
    balances[member.id] = 0;
  });
  
  // Calculate balances based on expenses
  group.expenses.forEach(expense => {
    const amount = Number(expense.amount);
    const splitAmount = amount / expense.splitBetween.length;
    
    // Payer gets credited
    balances[expense.paidBy] = (balances[expense.paidBy] || 0) + amount;
    
    // Everyone who benefited gets debited
    expense.splitBetween.forEach(memberId => {
      balances[memberId] = (balances[memberId] || 0) - splitAmount;
    });
  });
  
  // Simplify debts
  const debts: DebtCalculation[] = [];
  const debtors = Object.entries(balances).filter(([, balance]) => balance < -0.01).sort((a, b) => a[1] - b[1]);
  const creditors = Object.entries(balances).filter(([, balance]) => balance > 0.01).sort((a, b) => b[1] - a[1]);
  
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const [debtorId, debtorBalance] = debtors[i];
    const [creditorId, creditorBalance] = creditors[j];
    
    const amount = Math.min(-debtorBalance, creditorBalance);
    
    if (amount > 0.01) {
      debts.push({
        from: debtorId,
        to: creditorId,
        amount: Math.round(amount * 100) / 100,
      });
    }
    
    debtors[i] = [debtorId, debtorBalance + amount];
    creditors[j] = [creditorId, creditorBalance - amount];
    
    if (Math.abs(debtors[i][1]) < 0.01) i++;
    if (Math.abs(creditors[j][1]) < 0.01) j++;
  }
  
  return debts;
}

export function getMemberById(members: (GroupMember | any)[], id: string | number): GroupMember | undefined {
  return members.find(m => m.id == id);
}

export function getTotalGroupExpenses(group: Group): number {
  return group.expenses.reduce((sum, exp) => sum + Number(exp.amount), 0);
}

export function getUserBalance(group: Group, userId: string | number): number {
  let balance = 0;
  
  group.expenses.forEach(expense => {
    const amount = Number(expense.amount);
    const splitAmount = amount / expense.splitBetween.length;
    
    // Use loose equality to match IDs regardless of type (string/number)
    if (expense.paidBy == userId) {
      balance += amount;
    }
    
    if (expense.splitBetween.some(id => id == userId)) {
      balance -= splitAmount;
    }
  });
  
  return Math.round(balance * 100) / 100;
}
