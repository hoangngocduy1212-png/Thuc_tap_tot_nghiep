'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { getLandlordAppointmentsPage, getMyAppointmentsPage, updateAppointment, type AppointmentAction } from '@/features/appointments/api/appointments.api';
import type { AppointmentBucket, AppointmentItem, AppointmentRole } from '@/features/appointments/types';

const PAGE_SIZE = 20;

const ERROR_MESSAGES: Record<string, string> = {
  APPOINTMENT_EXPIRED: 'Lịch hẹn đã hết hạn phản hồi.',
  APPOINTMENT_LIMIT_EXCEEDED: 'Bạn đã có đủ 3 lịch đang chờ.',
  APPOINTMENT_SLOT_TAKEN: 'Khung giờ này vừa có lịch khác xác nhận. Hãy chọn giờ khác.',
  SLOT_TAKEN: 'Khung giờ này vừa có lịch khác xác nhận. Hãy chọn giờ khác.',
  APPOINTMENT_PAST_TIME: 'Khung giờ đã qua, vui lòng chọn thời gian khác.',
  APPOINTMENT_INVALID_SLOT: 'Giờ hẹn phải theo khung 30 phút.',
  INVALID_STATE_TRANSITION: 'Lịch đã được cập nhật ở nơi khác. Danh sách đã được làm mới.',
  LISTING_NOT_AVAILABLE: 'Tin đăng không còn nhận lịch hẹn.',
  NOT_FOUND: 'Không tìm thấy lịch hẹn hoặc bạn không có quyền thao tác.',
};

function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const code = error.response?.data?.error?.code as string | undefined;
    if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
    return error.response?.data?.error?.message ?? error.message ?? 'Không thể cập nhật lịch hẹn.';
  }
  return error instanceof Error ? error.message : 'Không thể cập nhật lịch hẹn.';
}

function successMessage(action: AppointmentAction): string {
  const messages: Record<AppointmentAction, string> = {
    confirm: 'Đã xác nhận lịch hẹn.',
    reject: 'Đã từ chối lịch hẹn.',
    'accept-counter': 'Đã đồng ý giờ hẹn mới.',
    cancel: 'Đã hủy lịch hẹn.',
    complete: 'Đã chốt lịch hoàn thành.',
    noshow: 'Đã ghi nhận người thuê không đến.',
    arrived: 'Đã ghi nhận bạn có mặt.',
    counter: 'Đã gửi đề xuất giờ mới.',
  };
  return messages[action];
}

export function useAppointments(role: AppointmentRole, listingId?: string, bucket?: AppointmentBucket) {
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [tabCounts, setTabCounts] = useState<Record<string, number>>({});
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busyId, setBusyId] = useState('');

  const loadPage = useCallback(async (targetPage: number, append = false, quiet = false) => {
    if (append) setLoadingMore(true);
    else if (!quiet) setLoading(true);
    setError('');
    try {
      const result = role === 'landlord'
        ? await getLandlordAppointmentsPage(targetPage, PAGE_SIZE, listingId, bucket)
        : await getMyAppointmentsPage(targetPage, PAGE_SIZE, bucket);
      setAppointments((current) => append ? [...current, ...result.appointments] : result.appointments);
      setTotal(result.meta.total);
      if (result.meta.tabCounts) setTabCounts(result.meta.tabCounts as Record<string, number>);
      setPage(targetPage);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      if (!quiet) setLoading(false);
      setLoadingMore(false);
    }
  }, [bucket, listingId, role]);

  useEffect(() => { void loadPage(1); }, [loadPage]);

  const reload = useCallback((quiet = false) => loadPage(1, false, quiet), [loadPage]);

  const includeAppointment = useCallback((appointment: AppointmentItem) => {
    setAppointments((current) => current.some((item) => item._id === appointment._id) ? current : [appointment, ...current]);
  }, []);

  const act = useCallback(async (id: string, action: AppointmentAction, payload?: { proposedTime: string }): Promise<boolean> => {
    if (busyId) return false;
    setBusyId(id);
    setError('');
    try {
      await updateAppointment(id, action, payload);
      setToast(successMessage(action));
      await loadPage(1);
      return true;
    } catch (actionError) {
      const message = errorMessage(actionError);
      setError(message);
      setToast('');
      if (message.includes('đã được cập nhật')) await loadPage(1);
      return false;
    } finally {
      setBusyId('');
    }
  }, [busyId, loadPage]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const loadMore = useCallback(() => {
    if (!loadingMore && appointments.length < total) void loadPage(page + 1, true);
  }, [appointments.length, loadPage, loadingMore, page, total]);

  return { appointments, total, tabCounts, loading, loadingMore, error, toast, busyId, hasMore: appointments.length < total, act, loadMore, reload, includeAppointment };
}