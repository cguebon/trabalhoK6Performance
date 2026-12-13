import { Trend, Rate, Counter } from 'k6/metrics';

export const orderDuration = new Trend('order_creation_duration', true);
export const orderSuccessRate = new Rate('order_success_rate');
export const totalOrdersCreated = new Counter('total_orders_created');
export const searchDuration = new Trend('search_duration', true);
