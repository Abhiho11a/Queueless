import api from './client';

export const qrApi = {
  getServiceQR: (serviceId) => api.get(`/qr/service/${serviceId}`),
  getBranchQR: (branchId) => api.get(`/qr/branch/${branchId}`),
};

