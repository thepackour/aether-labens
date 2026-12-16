package com.aetherlabens.domain.player.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
class PlayerControllerTest {

    @Autowired
    MockMvc mvc;

    @Test
    void 플레이어를_만들면_토큰을_주고_그_토큰으로_내_정보를_본다() throws Exception {
        String body = mvc.perform(post("/api/players")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"지성\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.colorMovesLeft").value(10))
                .andReturn().getResponse().getContentAsString();
        String token = body.replaceAll(".*\"token\":\"([^\"]+)\".*", "$1");

        mvc.perform(get("/api/players/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("지성"))
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    @Test
    void 토큰이_없으면_401() throws Exception {
        mvc.perform(get("/api/players/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void 이름이_비면_400() throws Exception {
        mvc.perform(post("/api/players").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\" \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void 청크는_1024바이트를_base64로_준다() throws Exception {
        mvc.perform(get("/api/world/chunks/0/0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cells").value(org.hamcrest.Matchers.hasLength(1368)));
        mvc.perform(get("/api/world/chunks/9/9")).andExpect(status().isNotFound());
    }
}
