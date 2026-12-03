from types import SimpleNamespace

from apps.core.services import get_duration_and_buffers


def test_duration_and_buffers_without_professional():
    procedure = SimpleNamespace(
        duration_minutes=45, buffer_before_minutes=10, buffer_after_minutes=5
    )

    assert get_duration_and_buffers(procedure=procedure) == (45, 10, 5)


def test_takes_largest_buffer_on_each_side_independently():
    procedure = SimpleNamespace(
        duration_minutes=45, buffer_before_minutes=10, buffer_after_minutes=5
    )
    professional = SimpleNamespace(default_buffer_before=0, default_buffer_after=15)

    assert get_duration_and_buffers(procedure=procedure, professional=professional) == (
        45,
        10,
        15,
    )
