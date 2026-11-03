-- fn_maint_expire_stories (BR-ST-02): one batch of ended stories; 0 when done.
-- @param {Int} $1:batch
SELECT processed FROM fn_maint_expire_stories($1::int);
