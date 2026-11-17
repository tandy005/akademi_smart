import { NextResponse } from 'next/server';
import { getDatabaseAsync, saveDatabaseAsync } from '@/lib/storage';
import { MonthlyDue, CashTransaction } from '@/lib/types';
import { requireAuth } from '@/lib/auth-session';
import { sql, hasDatabaseUrl } from '@/lib/neon';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const year = searchParams.get('year') ? Number(searchParams.get('year')) : new Date().getFullYear();
  const memberId = searchParams.get('memberId');

  const db = await getDatabaseAsync();
  let dues = db.dues.filter((d) => d.year === year);

  if (memberId) {
    dues = dues.filter((d) => d.memberId === memberId);
  }

  return NextResponse.json(
    {
      year,
      monthlyDueAmount: db.monthlyDueAmount,
      dues,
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
        { error: auth.errorResponse?.error || 'Akses ditolak: Hanya Pengurus yang dapat mengubah status kas' },
        { status: auth.errorResponse?.status || 403 }
      );
    }

    const body: {
      dueId: string;
      isPaid: boolean;
      paymentMethod?: 'Tunai' | 'Transfer Bank' | 'QRIS';
      amount?: number;
      note?: string;
      recordedBy?: string;
    } = await req.json();

    const db = await getDatabaseAsync();
    const dueIdx = db.dues.findIndex((d) => d.id === body.dueId);

    if (dueIdx === -1) {
      return NextResponse.json({ error: 'Data iuran tidak ditemukan' }, { status: 404 });
    }

    const due = db.dues[dueIdx];
    const member = db.members.find((m) => m.id === due.memberId);
    const memberName = member ? member.name : 'Anggota';
    const regNum = member ? member.registrationNumber : 'GMV';

    let newTx: CashTransaction | null = null;

    if (body.isPaid) {
      const now = new Date();
      const receiptNo = `KWT-${due.year}${String(due.month).padStart(2, '0')}-${regNum.slice(-3)}-${Math.floor(100 + Math.random() * 900)}`;

      due.isPaid = true;
      due.paidAt = now.toISOString();
      due.paymentMethod = body.paymentMethod || 'Tunai';
      due.amount = body.amount || due.amount || db.monthlyDueAmount;
      due.receiptNumber = receiptNo;
      due.note = body.note || 'Lunas';

      // Auto-record in Cash Transactions
      const txId = `tx-due-${due.id}`;
      const existingTxIdx = db.transactions.findIndex((t) => t.relatedDueId === due.id);

      newTx = {
        id: txId,
        type: 'INCOME',
        category: 'Iuran Kas',
        amount: due.amount,
        description: `Iuran Kas Bulan ${due.month}/${due.year} - ${memberName} (${regNum})`,
        date: now.toISOString().split('T')[0],
        relatedDueId: due.id,
        receiptNumber: receiptNo,
        recordedBy: body.recordedBy || 'Bendahara Kas',
      };

      if (existingTxIdx >= 0) {
        db.transactions[existingTxIdx] = newTx;
      } else {
        db.transactions.push(newTx);
      }
    } else {
      // Mark unpaid
      due.isPaid = false;
      due.paidAt = undefined;
      due.paymentMethod = undefined;
      due.receiptNumber = undefined;
      due.note = undefined;

      // Remove related transaction
      db.transactions = db.transactions.filter((t) => t.relatedDueId !== due.id);
    }

    db.dues[dueIdx] = due;
    await saveDatabaseAsync(db);

    // Direct synchronous update to Neon so subsequent queries immediately see the new state
    if (hasDatabaseUrl()) {
      try {
        await sql`
          INSERT INTO monthly_dues (
            id, member_id, month, year, amount, is_paid,
            paid_at, payment_method, receipt_number, note
          ) VALUES (
            ${due.id}, ${due.memberId}, ${due.month}, ${due.year}, ${due.amount}, ${due.isPaid},
            ${due.paidAt || null}, ${due.paymentMethod || null}, ${due.receiptNumber || null}, ${due.note || null}
          )
          ON CONFLICT (id) DO UPDATE SET
            is_paid = EXCLUDED.is_paid,
            amount = EXCLUDED.amount,
            paid_at = EXCLUDED.paid_at,
            payment_method = EXCLUDED.payment_method,
            receipt_number = EXCLUDED.receipt_number,
            note = EXCLUDED.note;
        `;

        if (body.isPaid && newTx) {
          await sql`
            INSERT INTO transactions (
              id, type, category, amount, description, date,
              related_due_id, receipt_number, recorded_by
            ) VALUES (
              ${newTx.id}, ${newTx.type}, ${newTx.category}, ${newTx.amount}, ${newTx.description}, ${newTx.date},
              ${newTx.relatedDueId || null}, ${newTx.receiptNumber || null}, ${newTx.recordedBy}
            )
            ON CONFLICT (id) DO UPDATE SET
              amount = EXCLUDED.amount,
              description = EXCLUDED.description,
              date = EXCLUDED.date,
              related_due_id = EXCLUDED.related_due_id,
              receipt_number = EXCLUDED.receipt_number,
              recorded_by = EXCLUDED.recorded_by;
          `;
        } else if (!body.isPaid) {
          await sql`DELETE FROM transactions WHERE related_due_id = ${due.id}`;
        }
      } catch (neonErr) {
        console.warn('Direct Neon sync warning in /api/dues:', neonErr);
      }
    }

    return NextResponse.json({ success: true, due });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}
