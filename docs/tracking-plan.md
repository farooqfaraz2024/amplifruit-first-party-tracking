# Tracking plan v1.0

The event contract is enforced at the collector. Common fields: event_id, device_id, optional user_id, timestamp, session_id, schema_version and analytics_consent. Optional simulator fields: simulated, sim_run, city, country.

| Event | Required properties | Optional properties |
|---|---|---|
| Page Viewed | page_path | — |
| session_start | — | — |
| session_end | — | — |
| Promotion Viewed | promotion_id, promotion_name, position | — |
| Promotion Clicked | promotion_id, promotion_name, position | — |
| Product List Viewed | list_name, product_count | category |
| Product List Filtered | list_name, filter_type, filter_value, category, sort, result_count | — |
| Products Searched | query, results_count, has_results | — |
| Product Requested | query | — |
| Product Clicked | product_id, product_name, category, price, currency, list_name, position | — |
| Product Viewed | product_id, product_name, category, price, currency, source, rating, origin | — |
| Product Shared | product_id, product_name, category, price, currency, share_channel | — |
| Product Reviewed | product_id, product_name, category, price, currency, review_rating, has_text | — |
| Product Added | product_id, product_name, category, price, currency, quantity, source, cart_size | cart_value |
| Product Removed | product_id, product_name, category, price, currency, quantity, source | cart_size, cart_value |
| Cart Quantity Updated | product_id, product_name, category, price, currency, old_quantity, new_quantity, cart_value | — |
| Cart Viewed | item_count, cart_value, products | — |
| Coupon Applied | coupon_code, cart_value | discount_type, discount_value, discount_amount |
| Coupon Denied | coupon_code, reason | — |
| Product Added to Wishlist | product_id, product_name, category, price, currency, source | wishlist_size |
| Product Removed from Wishlist | product_id, product_name, category, price, currency, source | wishlist_size |
| Wishlist Viewed | wishlist_size | — |
| Checkout Started | checkout_id, item_count, cart_value, coupon_code, logged_in, products | — |
| Checkout Step Viewed | checkout_id, step, step_name | — |
| Checkout Step Completed | checkout_id, step, step_name | shipping_method, payment_method |
| Shipping Method Selected | checkout_id, step, step_name, shipping_method, shipping_fee | — |
| Shipping Info Entered | checkout_id, step, step_name, shipping_method, shipping_fee, delivery_city | — |
| Payment Method Selected | checkout_id, step, step_name, payment_method | — |
| Payment Info Entered | checkout_id, step, step_name, payment_method | card_brand |
| Payment Failed | checkout_id, step, step_name, payment_method, reason | card_brand |
| Order Completed | order_id, checkout_id, revenue, subtotal, discount, shipping, tax, currency, coupon_code, item_count, payment_method, shipping_method, delivery_city, products | — |
| revenue_amount | $productId, $price, $quantity, $revenueType, $currency, product_name, category, order_id | reason |
| Order Confirmation Viewed | order_id, revenue | — |
| Checkout Experience Rated | order_id, score | — |
| Signed Up | signup_method, home_city | — |
| Logged In | login_method | — |
| Login Failed | login_method, reason | — |
| Logged Out | — | — |
| Profile Updated | home_city, membership_tier | — |
| Membership Changed | from_tier, to_tier | — |
| Order Reordered | original_order_id, item_count | — |
| Order Refunded | order_id, revenue, currency, reason | — |
| Newsletter Subscribed | source | — |
| Account Page Viewed | logged_in | — |
| Simulation Started | users, days, sim_run | — |
| $identify | — | — |

$identify also requires validated user_properties operations. Free text search and coupons are categorized; names, emails, phones, full addresses and card data are not collected.
