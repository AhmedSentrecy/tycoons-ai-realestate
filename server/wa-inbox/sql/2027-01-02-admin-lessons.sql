-- Applied 2 January 2027. What Ahmed teaches the Admin herself (server/wa-direct/teach.ts) has its own place beside Sara's lessons.
-- One row more; nobody else reads the channel.
insert into brain.channels (code) values ('admin') on conflict (code) do nothing;
