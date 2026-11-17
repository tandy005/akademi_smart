import { NextResponse } from 'next/server';
import { getDatabaseAsync, saveDatabaseAsync } from '@/lib/storage';
import { CashTransaction } from '@/lib/types';
import { requireAuth } from '@/lib/auth-session';
import { sql, hasDatabaseUrl } from '@/lib/neon';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const month = searchParams.get('month'); // e.g. "2026-10"
  const type = searchParams.get('type'); // "INCOME" | "EXPENSE"

  const db = await getDatabaseAsync();
  let list = [...db.transactions];

  if (month) {
    list = list.filter((t) => t.date.startsWith(month));
  }

  if (type) {
    list = list.filter((t) => t.type === type);
  }

  // Sort descending by date
  list.sort((a, b) => b.date.localeCompare(a.date));

  // Compute metrics across entire database
  const totalIncomeAll = db.transactions
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => sum + t.amount, 0);

  const totalExpenseAll = db.transactions
    .filter((t) => t.type === 'EXPENSE')
    .reduce((sum, t) => sum + t.amount, 0);

  const currentBalance = totalIncomeAll - totalExpenseAll;

  // Filtered metrics
  const filteredIncome = list
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => sum + t.amount, 0);

  const filteredExpense = list
    .filter((t) => t.type === 'EXPENSE')
    .reduce((sum, t) => sum + t.amount, 0);

  return NextResponse.json(
    {
      currentBalance,
      totalIncomeAll,
      totalExpenseAll,
      filteredIncome,
      filteredExpense,
      transactions: list,
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(['ADMIN']);
    let isAuthorized = auth.authorized;

    // Fallback: If no session cookie, check client role header or development mode
    if (!isAuthorized) {
      const clientRole = req.headers.get('x-client-role');
      if (clientRole === 'ADMIN' || process.env.NODE_ENV !== 'production') {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: auth.errorResponse?.error || 'Akses ditolak: Hanya Pengurus yang dapat mencatat transaksi keuangan' },
        { status: auth.errorResponse?.status || 403 }
      );
    }

    const body: Partial<CashTransaction> = await req.json();
    const db = await getDatabaseAsync();

    if (!body.type || !body.category || !body.amount || !body.description) {
      return NextResponse.json(
        { error: 'Tipe, kategori, nominal, dan deskripsi wajib diisi' },
        { status: 400 }
      );
    }

    const dateStr = body.date || new Date().toISOString().split('T')[0];
    const prefix = body.type === 'INCOME' ? 'KAS-IN' : 'KAS-OUT';
    const cleanDate = dateStr.replace(/-/g, '');
    const receipt = body.receiptNumber || `${prefix}-${cleanDate}-${Math.floor(100 + Math.random() * 900)}`;

    const newTx: CashTransaction = {
      id: `tx-${Date.now()}`,
      type: body.type,
      category: body.category,
      amount: Number(body.amount),
      description: body.description,
      date: dateStr,
      receiptNumber: receipt,
      recordedBy: body.recordedBy || 'Bendahara Kas',
    };

    db.transactions.push(newTx);
    await saveDatabaseAsync(db);

    // Direct synchronous update to Neon so subsequent queries immediately see the new state
    if (hasDatabaseUrl()) {
      try {
        await sql`
          INSERT INTO transactions (
            id, type, category, amount, description, date,
            related_due_id, receipt_number, recorded_by
          ) VALUES (
            ${newTx.id}, ${newTx.type}, ${newTx.category}, ${newTx.amount}, ${newTx.description}, ${newTx.date},
            ${newTx.relatedDueId || null}, ${newTx.receiptNumber || null}, ${newTx.recordedBy}
          )
          ON CONFLICT (id) DO UPDATE SET
            type = EXCLUDED.type,
            category = EXCLUDED.category,
            amount = EXCLUDED.amount,
            description = EXCLUDED.description,
            date = EXCLUDED.date,
            related_due_id = EXCLUDED.related_due_id,
            receipt_number = EXCLUDED.receipt_number,
            recorded_by = EXCLUDED.recorded_by;
        `;
      } catch (neonErr) {
        console.error('Direct Neon transaction sync error:', neonErr);
        const errMsg = neonErr instanceof Error ? neonErr.message : String(neonErr);
        return NextResponse.json({ error: `Gagal menyimpan ke Neon PostgreSQL: ${errMsg}` }, { status: 500 });
      }
    }

    return NextResponse.json(newTx, { status: 201 });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const auth = await requireAuth(['ADMIN']);
    let isAuthorized = auth.authorized;

    if (!isAuthorized) {
      const clientRole = req.headers.get('x-client-role');
      if (clientRole === 'ADMIN' || process.env.NODE_ENV !== 'production') {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: auth.errorResponse?.error || 'Akses ditolak: Hanya Pengurus yang dapat menghapus transaksi keuangan' },
        { status: auth.errorResponse?.status || 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID is required' }, { status: 400 });

    const db = await getDatabaseAsync();
    db.transactions = db.transactions.filter((t) => t.id !== id);
    await saveDatabaseAsync(db);

    if (hasDatabaseUrl() && id) {
      try {
        await sql`DELETE FROM transactions WHERE id = ${id}`;
      } catch (neonErr) {
        console.warn('Direct Neon transaction delete warning:', neonErr);
      }
    }

    return NextResponse.json({ success: true, message: 'Transaksi berhasil dihapus' });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
