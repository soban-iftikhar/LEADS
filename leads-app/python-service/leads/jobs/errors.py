"""Errors a job handler raises to say how its ops.job_requests row ends."""


class JobSkipped(Exception):
    """The job can't run and retrying won't help (order unpaid, listing not live, row gone).
    The job is marked FAILED at once, with this message as its error, for the admin to read."""
