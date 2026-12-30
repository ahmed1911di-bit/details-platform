CREATE INDEX "enrollments_course" ON "enrollments" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "enrollments_order" ON "enrollments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "orders_course" ON "orders" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "orders_coupon" ON "orders" USING btree ("coupon_id");--> statement-breakpoint
CREATE INDEX "orders_provider_ref" ON "orders" USING btree ("provider_ref");--> statement-breakpoint
CREATE INDEX "orders_payment_ref" ON "orders" USING btree ("payment_ref");--> statement-breakpoint
CREATE INDEX "progress_item" ON "progress" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "push_user" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_device" ON "sessions" USING btree ("device_id");