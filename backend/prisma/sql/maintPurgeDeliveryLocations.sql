-- fn_maint_purge_delivery_locations: Daily.
-- @param {Int} $1:days?
SELECT deleted
FROM fn_maint_purge_delivery_locations($1::int);
