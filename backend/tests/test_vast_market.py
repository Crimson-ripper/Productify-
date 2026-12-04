"""Curating Vast.ai offers into partner listings. No network."""

import os
import time
import unittest
from unittest import mock

import vast_market as vm


def offer(i, gpu="RTX 4090", vram=24576, price=0.40, **kw):
    o = {"id": i, "gpu_name": gpu, "gpu_ram": vram, "num_gpus": 1, "dph_total": price, "reliability2": 0.99,
         "inet_down": 900, "inet_up": 500, "disk_space": 200, "cuda_max_good": 12.4, "verification": "verified",
         "geolocation": "Mumbai, IN", "cpu_cores_effective": 16, "cpu_ram": 65536, "cpu_name": "AMD EPYC"}
    o.update(kw)
    return o


class CurateTests(unittest.TestCase):
    def test_filters_and_markup(self):
        with mock.patch.dict(os.environ, {"VAST_MARKUP": "2.5"}):  # above the 2.05 floor
            rows = vm.curate([
                offer(1),
                offer(2, vram=4096),                  # too little VRAM
                offer(3, reliability2=0.8),           # unreliable
                offer(4, gpu="CMP 170HX"),            # mining card
                offer(5, num_gpus=2),                 # multi-GPU
                offer(6, inet_up=20),                 # slow upload
                offer(7, verification="unverified"),  # not verified
            ])
        self.assertEqual([r["offer_id"] for r in rows], [1])
        r = rows[0]
        self.assertEqual((r["id"], r["price"], r["vram"], r["provider"], r["availability"]), ("vast-1", 1.0, "24 GB", "vast", "available"))
        self.assertTrue(r["partner"])

    def test_cheapest_few_per_model(self):
        rows = vm.curate([offer(i, price=0.1 * i) for i in range(1, 7)] + [offer(99, gpu="RTX 3090", price=0.2)])
        by = {}
        for r in rows:
            by.setdefault(r["gpu"], []).append(r["offer_id"])
        self.assertEqual(by["RTX 4090"], [1, 2, 3])
        self.assertEqual(by["RTX 3090"], [99])

    def test_markup_at_least_105_percent(self):
        for v in ("0.5", "1.45", "abc", ""):
            with mock.patch.dict(os.environ, {"VAST_MARKUP": v}):
                self.assertEqual(vm.markup(), 2.05, v)
        with mock.patch.dict(os.environ, {"VAST_MARKUP": "2.2"}):
            self.assertEqual(vm.markup(), 2.2)

    def test_price_uses_our_disk_and_rounds_up(self):
        # The RTX 4070 we rented: $0.12 GPU + $0.2667/GB/month x 40 GB = $0.1348/h, x 2.05 = $0.2764
        o = offer(1, price=0.123, dph_base=0.12, storage_cost=0.26666666)
        self.assertAlmostEqual(vm.real_cost(o), 0.13481, places=4)
        self.assertEqual(vm.curate([o])[0]["price"], 0.28)
        self.assertEqual(vm.renter_price(0.2), 0.41)  # exactly 0.41 stays 0.41

    def test_bandwidth_is_part_of_the_cost(self):
        # $0.012/GB each way, 1 GB down + 1 GB up per hour for a GPU rental: +$0.024/h before the markup
        o = offer(2, price=0.123, dph_base=0.12, storage_cost=0.26666666, inet_down_cost=0.012, inet_up_cost=0.012)
        self.assertAlmostEqual(vm.real_cost(o), 0.13481 + 0.024, places=4)
        self.assertEqual(vm.real_cost(o, 40, (1.0, 9.0)) - vm.real_cost(o, 40, (0, 0)), 0.12)  # a Gamezone stream hour

    def test_hosts_with_expensive_bandwidth_are_left_out(self):
        cheap = offer(3, inet_down_cost=0.005, inet_up_cost=0.005)
        pricey = offer(4, inet_down_cost=0.03, inet_up_cost=0.001)
        self.assertEqual([r["offer_id"] for r in vm.valid_rows([cheap, pricey])], [3])

    def test_cache_goes_stale(self):
        c = vm.OfferCache()
        c.rows, c.at = [{"id": "vast-1"}], time.time() - vm.STALE_S - 1
        self.assertEqual(c.fresh(), [])
        self.assertIsNone(c.get("vast-1"))


if __name__ == "__main__":
    unittest.main()
