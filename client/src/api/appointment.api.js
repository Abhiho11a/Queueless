import api from './client';

export const appointmentApi = {
  getAvailableSlots: (serviceId, date) =>
    api.get('/appointments/slots', { params: { serviceId, date } }),

  bookAppointment: (data) => api.post('/appointments/book', data),

  checkInAppointment: (appointmentId) => api.post(`/appointments/${appointmentId}/check-in`),

  confirmAppointment: (appointmentId) => api.patch(`/appointments/desk/${appointmentId}/confirm`),

  staffCheckInAppointment: (appointmentId) => api.post(`/appointments/desk/${appointmentId}/check-in`),

  markNoShow: (appointmentId) => api.patch(`/appointments/desk/${appointmentId}/no-show`),

  cancelAppointment: (appointmentId) => api.patch(`/appointments/${appointmentId}/cancel`),

  getMyAppointments: () => api.get('/appointments/my'),

  getMyAppointment: (appointmentId) => api.get(`/appointments/my/${appointmentId}`),

  // Staff / branch-manager desk view (membership-scoped).
  getDeskAppointments: (params) => api.get('/appointments/desk', { params }),
};
